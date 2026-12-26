// Cancels a booked interview.

import { withAccess, type Actor, type UserActor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType } from "@/data/comms/ics";
import {
  appBaseUrl,
  eventDescription,
  interviewSummary,
  locationText,
  type InterviewFacts,
} from "@/data/comms/interview-emails/event-words";
import { candidateCancelledEmail } from "@/data/comms/interview-emails/to-candidate";
import { staffCancelledEmail } from "@/data/comms/interview-emails/to-staff";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/data/comms/messages/system-send";
import { HiringInputError } from "@/data/hiring/errors";
import { lockInterviewersTx, staffByIdsTx } from "@/data/hiring/interview-staff";
import { interviewerIdsTx, lockInterviewTx, markCancelledTx } from "@/data/hiring/interview-changes";
import { interviewContextTx } from "@/data/hiring/interviews";
import { parseCancelNote, type InterviewVia } from "@/data/hiring/interview-input";
import { runAfterResponse } from "@/data/http/after-response";
import { deleteEvent } from "@/data/platform/google-calendar/events";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { type StaffSend, icalUidFor, sendStaffInvites } from "./interview-invites";
import { calendarStateTx } from "./interview-calendar-state";
import { INTERVIEW_CANCEL_NEEDS_RECONNECT } from "./interview-refusals";
import { dropSilently, googleFailure } from "./interview-google-events";
import { firstNameOf } from "@/data/core/first-name";

const CANCEL_ACTION = "interview.cancelled";

export type Cancelled = { interviewId: string; via: InterviewVia; emailed: boolean; googleDeleted: boolean; googleAlsoNeeded: boolean };
type CancelPrepared = Cancelled & { applicationId: string; queued: QueuedSystemMessage | null; staffSends: StaffSend[] };

/**
 * E14-REQ-21 (and the disconnected-calendar rule, John 2026-12-16): cancels a Scheduled, not yet ended interview.
 * Google: `events.delete` with `sendUpdates=all` (404 and 410 count as already gone). `.ics`: `sequence` + 1 and a
 * `METHOD:CANCEL` file to everyone. With no calendar connected a Google interview is cancelled in the app only
 * (`googleAlsoNeeded`). Reconnect needed refuses. The candidate always gets the cancelled email, with the note.
 * An outcome on the application does not stop a cancel.
 */
export async function cancelInterview(actor: Actor | null, interviewId: string, rawNote: unknown): Promise<ActionResult<Cancelled>> {
  const record = { type: "interview", id: interviewId };
  const refused = await permissionFirst<Cancelled>(actor, "message.send", CANCEL_ACTION, record);
  if (refused) return refused;
  const note = parseCancelNote(rawNote);
  if (!note.ok) return fail("invalid_input", note.message, { note: note.message });
  const now = new Date();
  try {
    const prepared = await withAccess<CancelPrepared | null>(
      actor,
      {
        permission: "message.send",
        action: CANCEL_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, via: r.via, emailed: r.emailed, googleDeleted: r.googleDeleted }),
      },
      async (tx, a) => {
        const row = await lockInterviewTx(tx, interviewId);
        if (!row) return null;
        const via = row.via;
        if (row.status !== "scheduled" || !via || !row.startsAt || row.startsAt.getTime() + row.lengthMinutes * 60_000 <= now.getTime()) {
          throw new HiringInputError("gone", "This interview can't be cancelled any more.");
        }
        const applicationId = row.applicationId;
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        const calendar = await calendarStateTx(tx);
        if (via === "google" && calendar.reconnectNeeded) throw new HiringInputError("google_reconnect", INTERVIEW_CANCEL_NEEDS_RECONNECT);
        const appOnly = via === "google" && !calendar.connected;
        const oldIds = await interviewerIdsTx(tx, interviewId);
        await lockInterviewersTx(tx, oldIds);
        const sequence = via === "ics" ? row.sequence + 1 : row.sequence;
        await markCancelledTx(tx, interviewId, { userId: a.userId, note: note.value, sequence }, now);

        const [scheduler] = await staffByIdsTx(tx, [a.userId]);
        const baseUrl = appBaseUrl();
        const endsAt = new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000);
        const facts: InterviewFacts = {
          title: row.title,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: row.startsAt,
          lengthMinutes: row.lengthMinutes,
          placeKind: row.placeKind,
          place: row.place,
          meetUrl: row.meetUrl,
          note: row.note,
        };
        const icalUid = row.icalUid ?? icalUidFor(interviewId);
        const organizer = addressOf(process.env.EMAIL_FROM ?? "");
        const cancelFile = (email: string, name: string): string =>
          buildInvite({
            method: "CANCEL",
            uid: icalUid,
            sequence,
            stamp: now,
            start: row.startsAt as Date,
            end: endsAt,
            summary: interviewSummary(facts),
            location: locationText(facts),
            description: eventDescription(facts, baseUrl),
            organizerEmail: organizer,
            attendeeEmail: email,
            attendeeName: name,
          });
        let queued: QueuedSystemMessage | null = null;
        if (context.email) {
          const mail = candidateCancelledEmail(
            {
              firstName: firstNameOf(context.personName),
              roleTitle: context.roleTitle,
              startsAt: row.startsAt,
              note: note.value,
              schedulerFirstName: firstNameOf(scheduler?.name ?? a.name),
              via,
              base: baseUrl,
            },
            await automaticTemplateTx(tx, "interview_cancelled"),
          );
          queued = await queueSystemMessageTx(
            tx,
            { kind: "system", job: "comms" },
            {
              applicationId,
              kind: "interview",
              subject: mail.subject,
              body: mail.body,
              replyTo: scheduler?.email ?? a.email,
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: cancelFile(context.email, context.personName), contentType: icsContentType("CANCEL") }] } : {}),
            },
          );
        }
        const staffSends: StaffSend[] = [];
        if (via === "ics") {
          for (const s of (await staffByIdsTx(tx, oldIds)).filter((p) => p.hiring)) {
            const mail = staffCancelledEmail({ schedulerName: scheduler?.name ?? a.name, candidateName: context.personName, roleTitle: context.roleTitle, startsAt: row.startsAt, removedOnly: false });
            staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: cancelFile(s.email, s.name), method: "CANCEL" });
          }
        }
        let googleDeleted = false;
        if (via === "google" && !appOnly && row.googleEventId) {
          try {
            const ownerId = row.calendarOwnerId ?? row.scheduledBy;
            const on = await staffByIdsTx(tx, oldIds);
            if (on.some((s) => !s.hiring && s.id !== ownerId)) {
              await dropSilently(row.googleEventId, facts, baseUrl, [context.email, ...on.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)]);
            }
            await deleteEvent(row.googleEventId, "all");
            googleDeleted = true;
          } catch (error) {
            googleFailure(error, INTERVIEW_CANCEL_NEEDS_RECONNECT);
          }
        }
        return { interviewId, applicationId, via, emailed: queued !== null, googleDeleted, googleAlsoNeeded: appOnly, queued, staffSends };
      },
    );
    if (!prepared) return fail("not_found", "This interview isn't available.");
    if (prepared.queued) sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId: id, via, emailed, googleDeleted, googleAlsoNeeded } = prepared;
    return ok({ interviewId: id, via, emailed, googleDeleted, googleAlsoNeeded });
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}
