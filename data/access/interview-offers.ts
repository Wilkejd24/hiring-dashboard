import { templateScorecardItemsTx } from "@/data/hiring/scorecards";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { withAccess, type Actor } from "./index";
import { applicantLinkUrl, canEmailLinks, emailLinkTx, sendAfterResponse } from "./applicant";
import { calendarStateTx } from "./interviews";
import { calendarsOf, teamBusy } from "./team-availability";
import { hiringResult, permissionFirst } from "./roles";
import { EMAIL_NOT_CONFIGURED } from "./steps";
import { recordAuditEvent } from "@/data/core/audit";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { offerInterviewEmail } from "@/data/comms/interview-emails/to-candidate";
import { queueSystemMessageTx, SystemMessageInputError } from "@/data/comms/messages/system-send";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { HiringInputError } from "@/data/hiring/errors";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { interviewContextTx } from "@/data/hiring/interviews";
import { staffByIdsTx } from "@/data/hiring/interview-staff";
import { lockInterviewTx, parseOfferInput, replaceSlotsTx, type OfferInput, type OfferMode } from "@/data/hiring/interview-offers";
import { interviewTypeLabel, readSchedulingSettingsTx } from "@/data/hiring/scheduling-settings";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { slotWindow } from "@/data/hiring/slots";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { firstNameOf } from "@/data/core/first-name";

/**
 * Epic 14, story 14.5 (E14-REQ-40, 41, 45, 46): the hiring manager offers times and the candidate
 * picks. Staff side: offer (or offer again), withdraw an offer, copy the personal scheduling link.
 * All need `message.send`. Nothing is held on a calendar (D14-6); the only Google call reads free/busy.
 * Audit (INV-9): `interview.times_offered` (interview id, application id, mode, slot count, window
 * days), `interview.offer_cancelled`, `interview.link_copied`: ids, enums and counts only, never a
 * time, a note, an address or a token.
 */

const OFFER_ACTION = "interview.times_offered";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APPLICATION_NOT_FOUND = "This candidate isn't available.";
export const OFFER_CLOSED = "This application has an outcome, so an interview can't be scheduled.";
export const OFFER_NO_EMAIL = "This candidate has no email address, so times can't be offered.";
export const OFFER_GONE = "Those times were already picked or withdrawn. Reload the page.";
export const OPEN_NEEDS_CALENDAR = "Any of my open times needs the connected calendar.";

export type DeliveredBy = "email" | "staff";
export type Offered = {
  interviewId: string;
  applicationId: string;
  offerMode: OfferMode;
  slotCount: number;
  windowDays: number | null;
  deliveredBy: DeliveredBy;
  /** Only when staff deliver it themselves: the personal link and role title, returned once to the signed-in staff member. */
  link?: { url: string; roleTitle: string };
};

/**
 * E14-REQ-40, 41, 45: offers times and emails the candidate "Pick a time for your interview" with
 * their personal `/my` link (a fresh link; the older ones keep working). With `interviewId` of an
 * Offered interview it offers new times: the slots are replaced, `offered_at` is now and the
 * none-work answer is cleared.
 */
export async function offerInterview(actor: Actor | null, applicationId: string, raw: unknown): Promise<ActionResult<Offered>> {
  const refused = await permissionFirst<Offered>(actor, "message.send", OFFER_ACTION, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (!canEmailLinks()) return fail("email_unavailable", EMAIL_NOT_CONFIGURED);
  const now = new Date();
  const settings = await getDb().transaction((tx) => readSchedulingSettingsTx(tx));
  const parsed = parseOfferInput(raw, now, settings);
  if (!parsed.ok) return fail("invalid_input", "Check the highlighted fields.", parsed.errors);
  const input = parsed.value;
  // E15-REQ-03: "any of my open times" is only sent when every interviewer's calendar can be read.
  if (input.offerMode === "open") {
    const calendar = await calendarStateTx(getDb());
    if (calendar.connected) {
      const { timeMin, timeMax } = slotWindow(now, input.windowDays);
      try {
        const team = await teamBusy(getDb(), input.interviewerIds, timeMin, timeMax);
        if (team.unreadable.length > 0) {
          return fail("invalid_input", "Check the highlighted fields.", { offerMode: `Couldn't read ${calendarsOf(team.unreadable)}. Ask them to connect it, or pick times yourself.` });
        }
      } catch (error) {
        if (!(error instanceof GoogleCalendarError)) throw error;
        // The church calendar itself didn't answer: the candidate's page reads it again before showing any time.
      }
    }
  }
  const deliveredBy: DeliveredBy = raw && typeof raw === "object" && (raw as Record<string, unknown>).deliveredBy === "staff" ? "staff" : "email";
  try {
    const result = await withAccess<(Offered & { queued: Awaited<ReturnType<typeof queueSystemMessageTx>> | null }) | null>(
      actor,
      {
        permission: "message.send",
        action: OFFER_ACTION,
        record: { type: "interview", id: (r) => r.interviewId },
        details: (r) => ({ applicationId, offerMode: r.offerMode, slotCount: r.slotCount, delivered_by: r.deliveredBy, ...(r.windowDays ? { windowDays: r.windowDays } : {}) }),
      },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        if (context.outcome) throw new HiringInputError("closed", OFFER_CLOSED);
        if (!context.email) throw new HiringInputError("no_email", OFFER_NO_EMAIL);

        const calendar = await calendarStateTx(tx);
        if (input.offerMode === "open" && !calendar.connected) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { offerMode: OPEN_NEEDS_CALENDAR });
        if (input.placeKind === "meet" && !calendar.connected) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { placeKind: "Google Meet needs the connected calendar. Choose another place." });
        }
        const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : a.userId;
        const interviewerIds = [...new Set([...input.interviewerIds, ownerId])];
        const interviewers = await staffByIdsTx(tx, interviewerIds);
        const active = new Set((await staffByIdsTx(tx, input.interviewerIds, { activeOnly: true })).map((s) => s.id));
        const known = new Set(interviewers.filter((s) => s.id === ownerId || active.has(s.id)).map((s) => s.id));
        if (interviewerIds.some((id) => !known.has(id))) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
        }
        const [scheduler] = await staffByIdsTx(tx, [a.userId]);
        const typeName = input.typeId ? interviewTypeLabel(input.typeId) : null;
        if (input.typeId && !typeName) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { typeId: "Choose Phone, Video or In person." });

        const at = new Date();
        let interviewId = input.interviewId;
        if (interviewId) {
          const existing = await lockInterviewTx(tx, applicationId, interviewId);
          if (!existing || (existing.status !== "offered" && existing.status !== "requested")) throw new HiringInputError("not_offered", OFFER_GONE);
          await tx
            .update(interview)
            .set({
              title: input.title,
              typeName,
              // Offering other times reopens the pick: a requested time (never booked) is dropped.
              status: "offered" as const,
              requestedStartsAt: null,
              requestedAt: null,
              backupStartsAt: null,
              firstDeclinedAt: null,
              declinedStarts: null,
              lengthMinutes: input.lengthMinutes,
              placeKind: input.placeKind,
              place: input.placeKind === "meet" ? null : input.place,
              note: input.note,
              interviewerNote: input.interviewerNote,
              scorecardItems: await templateScorecardItemsTx(tx, input.templateId),
              offerMode: input.offerMode,
              windowDays: input.offerMode === "open" ? input.windowDays : null,
              offeredAt: at,
              noneWorkAt: null,
              noneWorkNote: null,
              scheduledBy: a.userId,
              updatedAt: at,
            })
            .where(eq(interview.id, interviewId));
          await tx.delete(interviewInterviewer).where(eq(interviewInterviewer.interviewId, interviewId));
        } else {
          interviewId = uuidv7();
          await tx.insert(interview).values({
            id: interviewId,
            applicationId,
            title: input.title,
            typeName,
            status: "offered",
            startsAt: null,
            lengthMinutes: input.lengthMinutes,
            placeKind: input.placeKind,
            place: input.placeKind === "meet" ? null : input.place,
            note: input.note,
            interviewerNote: input.interviewerNote,
              scorecardItems: await templateScorecardItemsTx(tx, input.templateId),
            via: null,
            scheduledBy: a.userId,
            offerMode: input.offerMode,
            windowDays: input.offerMode === "open" ? input.windowDays : null,
            offeredAt: at,
            createdAt: at,
            updatedAt: at,
          });
        }
        await tx.insert(interviewInterviewer).values(interviewerIds.map((userId) => ({ interviewId: interviewId!, userId, createdAt: at })));
        await replaceSlotsTx(tx, interviewId, input.offerMode === "slots" ? input.slots : [], uuidv7, at);

        const base = {
          interviewId,
          applicationId,
          offerMode: input.offerMode,
          slotCount: input.offerMode === "slots" ? input.slots.length : 0,
          windowDays: input.offerMode === "open" ? input.windowDays : null,
          deliveredBy,
        };
        if (deliveredBy === "staff") {
          // No email: the staff member sends the link themselves. Same kind of personal link as "Copy scheduling link".
          const issued = await issueLinkTx(tx, applicationId);
          if (!issued) throw new HiringInputError("no_email", OFFER_NO_EMAIL);
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "applicant_link.issued",
            outcome: "allowed",
            recordType: "application",
            recordId: applicationId,
            details: { applicationId, linkId: issued.linkId, reason: "interview_copy", messageId: null, actor: "user" },
          });
          return { ...base, queued: null, link: { url: applicantLinkUrl(issued.token), roleTitle: context.roleTitle } };
        }

        const offerTemplate = await automaticTemplateTx(tx, "interview_offer");
        const subject = offerInterviewEmail({ ...emailFacts(input, context.roleTitle, context.personName, scheduler?.name ?? a.name, typeName), url: "" }, offerTemplate).subject;
        const linked = await emailLinkTx(tx, { applicationId, roleTitle: context.roleTitle }, "interview", {
          kind: "interview",
          subject,
          body: (url) => offerInterviewEmail({ ...emailFacts(input, context.roleTitle, context.personName, scheduler?.name ?? a.name, typeName), url }, offerTemplate).body,
          actor: "system",
          replyTo: scheduler?.email ?? a.email,
        });
        if (!linked) throw new HiringInputError("no_email", OFFER_NO_EMAIL);
        return { ...base, queued: linked.queued };
      },
    );
    if (!result) return fail("not_found", APPLICATION_NOT_FOUND);
    if (result.queued) sendAfterResponse([result.queued]);
    const { queued: _queued, ...offered } = result;
    void _queued;
    return ok(offered);
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}

function emailFacts(input: OfferInput, roleTitle: string, personName: string, schedulerName: string, typeName: string | null) {
  return {
    typeName,
    firstName: firstNameOf(personName),
    roleTitle,
    title: input.title,
    lengthMinutes: input.lengthMinutes,
    placeKind: input.placeKind,
    place: input.place,
    note: input.note,
    schedulerFirstName: firstNameOf(schedulerName),
    offerMode: input.offerMode,
    windowDays: input.windowDays,
    slots: input.slots,
  };
}
