import { and, eq, inArray, lte } from "drizzle-orm";
import { withAccess, type Actor, type UserActor } from "./index";
import { canEmailLinks, emailLinkTx, sendAfterResponse } from "./applicant";
import { sendAsks, whoMaySeeTx, type Ask } from "./interview-asks";
import { confirmRequestedInterview, REQUEST_GONE, REQUEST_PASSED } from "./interview-confirm";
import { calendarStateTx } from "./interviews";
import { hiringResult, permissionFirst } from "./roles";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { pickAgainEmail } from "@/data/comms/interview-emails/to-candidate";
import { messageEmail } from "@/data/comms/email-body";
import type { QueuedSystemMessage } from "@/data/comms/messages/system-send";
import { staffBaseUrl } from "@/data/core/addresses";
import { NotPermittedError } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { type ConfirmClaims } from "@/data/hiring/confirm-token";
import { HiringInputError } from "@/data/hiring/errors";
import { answersTx, requiredInterviewersTx, type InterviewAnswer } from "@/data/hiring/interview-answers";
import { lockInterviewTx, offeredInterviewsTx, OFFER_WINDOW_DEFAULT } from "@/data/hiring/interview-offers";
import { interviewContextTx } from "@/data/hiring/interviews";
import { lockInterviewersTx, staffByIdsTx, type StaffChoice } from "@/data/hiring/interview-staff";
import { interview, interviewInterviewer, interviewSlot } from "@/data/hiring/schema";
import { can } from "@/data/identity/permissions";
import { runAfterResponse } from "@/data/http/after-response";
import { getDb, type Tx } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";
import { firstNameOf } from "@/data/core/first-name";

/**
 * Story 15.3 (E15-REQ-20..24): with two or more interviewers, each says Confirm or "Doesn't work" for the
 * time the candidate asked for. It books when all have confirmed. One "Doesn't work" moves to the backup
 * and everyone is asked again; if there is no backup left, the candidate is emailed to pick again from fresh
 * times. A scheduler (`message.send`) may answer for someone or replace them. Everything runs under the
 * interview's row lock, so two answers at the same moment are taken one after the other and it books once.
 */

const ANSWER_ACTION = "interview.time_answered";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const UNAVAILABLE = "This interview isn't available.";
export const ALREADY_ANSWERED = "An answer for this time is already recorded.";

export type AnswerOutcome = {
  applicationId: string;
  roleId: string;
  /** `waiting`: others haven't answered. `backup`: everyone is asked about the backup. `reopened`: the candidate picks again. `unbooked`: all confirmed but booking failed. */
  kind: "booked" | "waiting" | "backup" | "reopened" | "unbooked";
  busyWarning: boolean;
  unreadable: boolean;
  message: string | null;
};

type Recorded = {
  applicationId: string;
  roleId: string;
  answer: InterviewAnswer;
  onBehalf: boolean;
  next: "book" | "waiting" | "backup" | "reopened";
  ask: Ask | null;
  queued: QueuedSystemMessage | null;
  tellScheduler: { to: StaffChoice; candidateName: string; roleTitle: string; roleId: string; applicationId: string } | null;
};

type AnswerOptions = { forUserId?: string; claims?: ConfirmClaims; source: "card" | "email" };

export async function answerRequest(actor: Actor | null, interviewId: string, answer: InterviewAnswer, options: AnswerOptions, now: Date = new Date()): Promise<ActionResult<AnswerOutcome>> {
  if (!UUID.test(interviewId) || (options.forUserId !== undefined && !UUID.test(options.forUserId))) return fail("not_found", UNAVAILABLE);
  const refused = await permissionFirst<AnswerOutcome>(actor, "candidate.view", ANSWER_ACTION, { type: "interview", id: interviewId });
  if (refused) return refused;
  let recorded: Recorded | null;
  try {
    recorded = await withAccess<Recorded | null>(
      actor,
      {
        permission: "candidate.view",
        action: ANSWER_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, answer: r.answer, onBehalf: r.onBehalf, source: options.source }),
      },
      (tx, a) => recordAnswerTx(tx, a, interviewId, answer, options, now),
    );
  } catch (error) {
    return hiringResult(error);
  }
  if (!recorded) return fail("not_found", UNAVAILABLE);
  const { applicationId, roleId, ask, queued, tellScheduler } = recorded;
  if (queued) sendAfterResponse([queued]);
  if (ask) runAfterResponse(() => sendAsks(ask));
  if (tellScheduler) runAfterResponse(() => sendNoTimesLeft(interviewId, tellScheduler));
  const outcome: AnswerOutcome = { applicationId, roleId, kind: recorded.next === "book" ? "booked" : recorded.next, busyWarning: false, unreadable: false, message: null };
  if (recorded.next !== "book") return ok(outcome);
  const booked = await confirmRequestedInterview(actor, interviewId, { source: options.source, asInterviewer: true }, now);
  if (booked.ok) return ok({ ...outcome, busyWarning: booked.data.busyWarning, unreadable: booked.data.unreadable.length > 0 });
  // The other of two last answers may have booked it first.
  const [row] = await getDb().select({ status: interview.status }).from(interview).where(eq(interview.id, interviewId));
  if (row?.status === "scheduled") return ok(outcome);
  return ok({ ...outcome, kind: "unbooked", message: booked.error.message });
}

async function recordAnswerTx(tx: Tx, a: UserActor, interviewId: string, answer: InterviewAnswer, options: AnswerOptions, now: Date): Promise<Recorded | null> {
  const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
  if (!found) return null;
  const applicationId = found.applicationId;
  const row = await lockInterviewTx(tx, applicationId, interviewId);
  if (!row || row.status !== "requested" || !row.requestedStartsAt || !row.requestedAt) throw new HiringInputError("not_requested", REQUEST_GONE);
  const claims = options.claims;
  if (claims && (claims.i !== interviewId || claims.t !== row.requestedStartsAt.getTime() || claims.r !== row.requestedAt.getTime() || claims.u !== a.userId)) {
    throw new HiringInputError("not_requested", REQUEST_GONE);
  }
  const [offer] = await offeredInterviewsTx(tx, applicationId, interviewId);
  const context = await interviewContextTx(tx, applicationId);
  if (!offer || !context) throw new HiringInputError("not_requested", REQUEST_GONE);
  if (context.outcome) throw new HiringInputError("closed", "This application has an outcome, so an interview can't be scheduled.");
  const calendar = await calendarStateTx(tx);
  const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
  const required = await requiredInterviewersTx(tx, offer, ownerId);
  if (required.length < 2) throw new HiringInputError("not_requested", REQUEST_GONE);

  const userId = options.forUserId ?? a.userId;
  const onBehalf = userId !== a.userId;
  if (onBehalf && !can(a, "message.send")) throw new NotPermittedError("on_behalf", "Only the person, or someone who can schedule, can answer for them.");
  if (!required.some((s) => s.id === userId)) {
    if (!onBehalf) throw new NotPermittedError("not_interviewer", "You aren't one of this interview's interviewers.");
    throw new HiringInputError("not_requested", REQUEST_GONE);
  }
  const answers = await answersTx(tx, interviewId, row.requestedAt);
  const already = answers.get(userId);
  // Confirming again is harmless (and retries a booking that failed); changing an answer is not possible.
  if (already && !(already === "confirmed" && answer === "confirmed")) throw new HiringInputError("answered", ALREADY_ANSWERED);
  if (answer === "confirmed" && row.requestedStartsAt.getTime() <= now.getTime()) throw new HiringInputError("passed", REQUEST_PASSED);

  if (!offer.interviewerIds.includes(userId)) await tx.insert(interviewInterviewer).values({ interviewId, userId, createdAt: now });
  await tx
    .update(interviewInterviewer)
    .set({ answer, answeredAt: now, answeredRequest: row.requestedAt, answeredBy: a.userId })
    .where(and(eq(interviewInterviewer.interviewId, interviewId), eq(interviewInterviewer.userId, userId)));

  const base = { applicationId, roleId: context.roleId, answer, onBehalf, ask: null, queued: null, tellScheduler: null };
  if (answer === "confirmed") {
    answers.set(userId, "confirmed");
    return { ...base, next: required.every((s) => answers.get(s.id) === "confirmed") ? "book" : "waiting" };
  }

  const at = new Date(Math.max(now.getTime(), row.requestedAt.getTime() + 1));
  const [scheduler] = await staffByIdsTx(tx, [offer.scheduledBy], { activeOnly: true });
  // Who may be told by email (Epic 16 story 2); the candidate's reply address stays the scheduler's.
  const [schedulerTold] = await whoMaySeeTx(tx, applicationId, scheduler ? [scheduler] : []);
  const backup = row.backupStartsAt && row.backupStartsAt.getTime() > now.getTime() ? row.backupStartsAt : null;
  if (backup) {
    // E15-REQ-22: the backup becomes the time asked about; the declined one is released. A new `requestedAt` voids every answer and link.
    await tx
      .update(interview)
      .set({ requestedStartsAt: backup, backupStartsAt: null, requestedAt: at, firstDeclinedAt: at, declinedStarts: [...offer.declinedStarts, row.requestedStartsAt], updatedAt: at })
      .where(eq(interview.id, interviewId));
    const ask: Ask = {
      interviewId,
      applicationId,
      roleId: context.roleId,
      candidateName: context.personName,
      roleTitle: context.roleTitle,
      typeName: row.typeName,
      title: offer.title,
      lengthMinutes: offer.lengthMinutes,
      startsAt: backup,
      backupStartsAt: null,
      requestedAt: at,
      recipients: await whoMaySeeTx(tx, applicationId, required),
      group: true,
      backupRound: true,
      inform: schedulerTold && !required.some((s) => s.id === schedulerTold.id) ? schedulerTold : null,
    };
    return { ...base, next: "backup", ask };
  }

  // Neither works: the candidate picks again. With the calendar, from every open time; without it, from what is left.
  const declined = [...offer.declinedStarts, row.requestedStartsAt, ...(row.backupStartsAt ? [row.backupStartsAt] : [])];
  await lockInterviewersTx(tx, required.map((s) => s.id));
  const open = calendar.connected;
  if (open) await tx.delete(interviewSlot).where(eq(interviewSlot.interviewId, interviewId));
  else {
    await tx.delete(interviewSlot).where(and(eq(interviewSlot.interviewId, interviewId), inArray(interviewSlot.startsAt, declined)));
    await tx.delete(interviewSlot).where(and(eq(interviewSlot.interviewId, interviewId), lte(interviewSlot.startsAt, now)));
  }
  const left = open ? 1 : (await tx.select({ id: interviewSlot.id }).from(interviewSlot).where(eq(interviewSlot.interviewId, interviewId))).length;
  await tx
    .update(interview)
    .set({
      status: "offered",
      requestedStartsAt: null,
      backupStartsAt: null,
      requestedAt: null,
      firstDeclinedAt: null,
      declinedStarts: declined,
      ...(open ? { offerMode: "open" as const, windowDays: offer.offerMode === "open" ? offer.windowDays : OFFER_WINDOW_DEFAULT } : {}),
      offeredAt: at,
      noneWorkAt: null,
      noneWorkNote: null,
      updatedAt: at,
    })
    .where(eq(interview.id, interviewId));
  let queued: QueuedSystemMessage | null = null;
  if (left > 0 && context.email && canEmailLinks()) {
    const template = await automaticTemplateTx(tx, "interview_pick_again");
    const facts = { firstName: firstNameOf(context.personName), roleTitle: context.roleTitle };
    const linked = await emailLinkTx(tx, { applicationId, roleTitle: context.roleTitle }, "interview", {
      kind: "interview",
      subject: pickAgainEmail({ ...facts, url: "" }, template).subject,
      body: (url) => pickAgainEmail({ ...facts, url }, template).body,
      actor: "system",
      replyTo: scheduler?.email ?? a.email,
    });
    queued = linked?.queued ?? null;
  }
  return {
    ...base,
    next: "reopened",
    queued,
    tellScheduler: !queued && schedulerTold ? { to: schedulerTold, candidateName: context.personName, roleTitle: context.roleTitle, roleId: context.roleId, applicationId } : null,
  };
}

/** No time is left to pick (no connected calendar) or the candidate couldn't be emailed: the scheduler offers other times. */
async function sendNoTimesLeft(interviewId: string, t: NonNullable<Recorded["tellScheduler"]>): Promise<void> {
  try {
    const base = staffBaseUrl();
    const body = [
      `Neither of ${t.candidateName}'s times for ${t.roleTitle} works, and they haven't been asked to pick again.`,
      "",
      "Please offer other times.",
      ...(base ? ["", `${base}/roles/${t.roleId}/applications/${t.applicationId}`] : []),
    ].join("\n");
    await sendEmail(messageEmail(t.to.email, `Offer other times to ${t.candidateName}`.replace(/\s+/g, " "), body, t.to.email));
  } catch (error) {
    console.error("interview.request_email_failed", { interviewId, ...errorFields(error) });
  }
}
