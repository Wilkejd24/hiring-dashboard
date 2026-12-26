import { and, eq, exists, inArray, lte } from "drizzle-orm";
import { withAccess, type Actor, type UserActor } from "./index";
import { canEmailLinks, emailLinkTx, sendAfterResponse } from "./applicant";
import { sendAsks, whoMaySeeTx, type Ask } from "./interview-asks";
import { confirmRequestedInterview, REQUEST_GONE, REQUEST_PASSED } from "./interview-confirm";
import { calendarStateTx, firstWord } from "./interviews";
import { hiringResult, permissionFirst } from "./roles";
import { automaticTemplateTx } from "@/src/comms/automatic-templates";
import { pickAgainEmail } from "@/src/comms/interview-emails/to-candidate";
import { messageEmail } from "@/src/comms/email-body";
import type { QueuedSystemMessage } from "@/src/comms/messages/system-send";
import { staffBaseUrl } from "@/src/core/addresses";
import { NotPermittedError } from "@/src/core/errors";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { readConfirmToken, type ConfirmClaims } from "@/src/hiring/confirm-token";
import { HiringInputError } from "@/src/hiring/errors";
import { answersTx, requiredInterviewersTx, type InterviewAnswer } from "@/src/hiring/interview-answers";
import { lockInterviewTx, offeredInterviewsTx, OFFER_WINDOW_DEFAULT } from "@/src/hiring/interview-offers";
import { interviewContextTx } from "@/src/hiring/interviews"; import { lockInterviewersTx, staffByIdsTx, type StaffChoice } from "@/src/hiring/interview-staff";
import { application, interview, interviewInterviewer, interviewSlot, role } from "@/src/hiring/schema";
import { formatChurchWhen } from "@/src/hiring/slots";
import { can } from "@/src/identity/permissions";
import { person } from "@/src/core/schema";
import { runAfterResponse } from "@/src/http/after-response";
import { getDb, type Tx } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";

/**
 * Story 15.3 (E15-REQ-20..24): with two or more interviewers, each says Confirm or "Doesn't work" for the
 * time the candidate asked for. It books when all have confirmed. One "Doesn't work" moves to the backup
 * and everyone is asked again; if there is no backup left, the candidate is emailed to pick again from fresh
 * times. A scheduler (`message.send`) may answer for someone or replace them. Everything runs under the
 * interview's row lock, so two answers at the same moment are taken one after the other and it books once.
 */

const ANSWER_ACTION = "interview.time_answered";
const REPLACE_ACTION = "interview.interviewer_replaced";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNAVAILABLE = "This interview isn't available.";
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
    const facts = { firstName: firstWord(context.personName), roleTitle: context.roleTitle };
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

/** E15-REQ-23: swaps one interviewer of a pending request for another, who is then asked. The calendar's owner stays. */
export async function replaceInterviewer(actor: Actor | null, interviewId: string, outUserId: string, inUserId: string): Promise<ActionResult<{ applicationId: string }>> {
  if (!UUID.test(interviewId) || !UUID.test(outUserId) || !UUID.test(inUserId)) return fail("not_found", UNAVAILABLE);
  const refused = await permissionFirst<{ applicationId: string }>(actor, "message.send", REPLACE_ACTION, { type: "interview", id: interviewId });
  if (refused) return refused;
  try {
    const done = await withAccess<{ applicationId: string; ask: Ask | null } | null>(
      actor,
      {
        permission: "message.send",
        action: REPLACE_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, fromUserId: outUserId, toUserId: inUserId }),
      },
      async (tx) => {
        const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
        if (!found) return null;
        const row = await lockInterviewTx(tx, found.applicationId, interviewId);
        if (!row || row.status !== "requested" || !row.requestedStartsAt || !row.requestedAt) throw new HiringInputError("not_requested", REQUEST_GONE);
        const [offer] = await offeredInterviewsTx(tx, found.applicationId, interviewId);
        const context = await interviewContextTx(tx, found.applicationId);
        if (!offer || !context) throw new HiringInputError("not_requested", REQUEST_GONE);
        const calendar = await calendarStateTx(tx);
        const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
        if (outUserId === ownerId) throw new HiringInputError("invalid_input", "The interview is booked on their calendar, so they can't be replaced.");
        if (!offer.interviewerIds.includes(outUserId)) throw new HiringInputError("not_requested", REQUEST_GONE);
        const [next] = await staffByIdsTx(tx, [inUserId], { activeOnly: true });
        if (!next || offer.interviewerIds.includes(inUserId) || inUserId === ownerId) throw new HiringInputError("invalid_input", "Choose someone who isn't already on the interview.");
        await lockInterviewersTx(tx, [...offer.interviewerIds, inUserId]);
        await tx.delete(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interviewId), eq(interviewInterviewer.userId, outUserId)));
        await tx.insert(interviewInterviewer).values({ interviewId, userId: inUserId, createdAt: new Date() });
        const required = await requiredInterviewersTx(tx, { ...offer, interviewerIds: [...offer.interviewerIds.filter((id) => id !== outUserId), inUserId] }, ownerId);
        const ask: Ask = {
          interviewId,
          applicationId: found.applicationId,
          roleId: context.roleId,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          typeName: row.typeName,
          title: offer.title,
          lengthMinutes: offer.lengthMinutes,
          startsAt: row.requestedStartsAt,
          backupStartsAt: row.backupStartsAt,
          requestedAt: row.requestedAt,
          recipients: [next],
          group: required.length >= 2,
          backupRound: row.firstDeclinedAt !== null,
          inform: null,
        };
        return { applicationId: found.applicationId, ask };
      },
    );
    if (!done) return fail("not_found", UNAVAILABLE);
    const ask = done.ask;
    if (ask) runAfterResponse(() => sendAsks(ask));
    return ok({ applicationId: done.applicationId });
  } catch (error) {
    return hiringResult(error);
  }
}

export type MyAsk = { interviewId: string; applicationId: string; roleId: string; candidateName: string; roleTitle: string; when: string; lengthMinutes: number; backupRound: boolean };

/** E15-REQ-21: the times waiting for the signed-in person's own answer, soonest first (Needs you). */
export async function listMyInterviewAsks(actor: Actor | null, now: Date = new Date()): Promise<MyAsk[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "interview.asks_listed", record: { type: "interview" }, details: (r) => ({ count: r.length }) },
    (tx, a) => myInterviewAsksTx(tx, a.userId, now),
  );
}

/** The same asks inside a caller's transaction (Today reads them with everything else). */
export async function myInterviewAsksTx(tx: Tx, userId: string, now: Date): Promise<MyAsk[]> {
  const calendar = await calendarStateTx(tx);
  // The calendar's owner must confirm even when not listed as an interviewer (the booking is made on their calendar).
  const owns = calendar.connected && calendar.ownerId === userId;
  const listed = exists(tx.select({ id: interviewInterviewer.userId }).from(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interview.id), eq(interviewInterviewer.userId, userId))));
  const rows = await tx
    .select({ id: interview.id, applicationId: interview.applicationId, roleId: application.roleId, candidateName: person.name, roleTitle: role.title })
    .from(interview)
    .innerJoin(application, eq(application.id, interview.applicationId))
    .innerJoin(person, eq(person.id, application.personId))
    .innerJoin(role, eq(role.id, application.roleId))
    .where(and(eq(interview.status, "requested"), owns ? undefined : listed))
    .orderBy(interview.requestedStartsAt, interview.id);
  if (rows.length === 0) return [];
  const asks: MyAsk[] = [];
  for (const r of rows) {
    const [offer] = await offeredInterviewsTx(tx, r.applicationId, r.id);
    const context = await interviewContextTx(tx, r.applicationId);
    if (!offer?.requestedStartsAt || !offer.requestedAt || !context || context.outcome || offer.requestedStartsAt.getTime() <= now.getTime()) continue;
    const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
    const required = await requiredInterviewersTx(tx, offer, ownerId);
    if (!required.some((s) => s.id === userId) || required.length < 2 || (await answersTx(tx, r.id, offer.requestedAt)).has(userId)) continue;
    // Epic 16: an owner who isn't listed on a limited role and isn't on its team doesn't see the candidate.
    if ((await whoMaySeeTx(tx, r.applicationId, required.filter((s) => s.id === userId))).length === 0) continue;
    const [full] = await tx.select({ firstDeclinedAt: interview.firstDeclinedAt }).from(interview).where(eq(interview.id, r.id));
    asks.push({
      interviewId: r.id,
      applicationId: r.applicationId,
      roleId: r.roleId,
      candidateName: r.candidateName,
      roleTitle: r.roleTitle,
      when: formatChurchWhen(offer.requestedStartsAt),
      lengthMinutes: offer.lengthMinutes,
      backupRound: Boolean(full?.firstDeclinedAt),
    });
  }
  return asks;
}

export type TokenAnswer =
  | { kind: "answered"; outcome: AnswerOutcome }
  | { kind: "refused"; reason: "invalid" | "gone" | "passed" | "expired" | "wrong_user" | "forbidden" | "answered" | "failed"; roleId: string | null; applicationId: string | null };

/** True when the token's interview needs everyone's answer (two or more on it), so the link records an answer. */
export async function needsEveryone(interviewId: string): Promise<boolean> {
  if (!UUID.test(interviewId)) return false;
  return getDb().transaction(async (tx) => {
    const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
    if (!found) return false;
    const [offer] = await offeredInterviewsTx(tx, found.applicationId, interviewId);
    if (!offer) return false;
    const calendar = await calendarStateTx(tx);
    const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
    return (await requiredInterviewersTx(tx, offer, ownerId)).length >= 2;
  });
}

/** The email's one-click Confirm or "Doesn't work" for a signed-in staff user. Never called without a session. */
export async function answerWithToken(actor: Actor, token: string, answer: InterviewAnswer, now: Date = new Date()): Promise<TokenAnswer> {
  const claims = await readConfirmToken(token);
  if (!claims) return { kind: "refused", reason: "invalid", roleId: null, applicationId: null };
  const [where] = UUID.test(claims.i)
    ? await getDb().select({ applicationId: interview.applicationId, roleId: application.roleId }).from(interview).innerJoin(application, eq(application.id, interview.applicationId)).where(eq(interview.id, claims.i))
    : [];
  const refuse = (reason: Extract<TokenAnswer, { kind: "refused" }>["reason"]): TokenAnswer => ({ kind: "refused", reason, roleId: where?.roleId ?? null, applicationId: where?.applicationId ?? null });
  if (actor.kind !== "user") return refuse("forbidden");
  if (claims.u !== actor.userId) return refuse("wrong_user");
  if (claims.e <= now.getTime()) return refuse("expired");
  const result = await answerRequest(actor, claims.i, answer, { claims, source: "email" }, now);
  if (result.ok) return { kind: "answered", outcome: result.data };
  const code = result.error.code;
  if (code === "forbidden" || code === "passed" || code === "answered") return refuse(code);
  if (code === "not_requested" || code === "not_found") return refuse("gone");
  return refuse("failed");
}
