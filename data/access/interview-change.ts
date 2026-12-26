// Changes a booked interview.

import { and, eq, sql } from "drizzle-orm";
import { withAccess, type Actor, type UserActor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { staffBaseUrl } from "@/data/core/addresses";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType, type InviteMethod } from "@/data/comms/ics";
import {
  appBaseUrl,
  eventDescription,
  interviewSummary,
  locationText,
  type InterviewFacts,
} from "@/data/comms/interview-emails/event-words";
import { candidateChangedEmail } from "@/data/comms/interview-emails/to-candidate";
import { staffCancelledEmail, staffChangedEmail, staffInterviewEmail } from "@/data/comms/interview-emails/to-staff";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/data/comms/messages/system-send";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { HiringInputError } from "@/data/hiring/errors";
import { lockInterviewersTx, staffByIdsTx } from "@/data/hiring/interview-staff";
import {
  diffInterview,
  interviewerIdsTx,
  lockInterviewTx,
  updateInterviewTx,
  type ChangedField,
} from "@/data/hiring/interview-changes";
import { interviewContextTx } from "@/data/hiring/interviews";
import { parseInterviewChange, type InterviewVia } from "@/data/hiring/interview-input";
import { interview } from "@/data/hiring/schema";
import { runAfterResponse } from "@/data/http/after-response";
import { patchEvent } from "@/data/platform/google-calendar/events";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { type StaffSend, icalUidFor, sendStaffInvites } from "./interview-invites";
import { INTERVIEW_GONE, INTERVIEW_CHANGE_CLOSED, INTERVIEW_NEEDS_RECONNECT, INTERVIEW_NOT_CONNECTED } from "./interview-refusals";
import { calendarStateTx } from "./interview-calendar-state";
import { dropSilently, googleFailure } from "./interview-google-events";
import { firstNameOf } from "@/data/core/first-name";

// ---------------------------------------------------------------------------
// Story 14.3: change (E14-REQ-20), cancel (E14-REQ-21), the Reconnect rule (E14-REQ-22)

const CHANGE_ACTION = "interview.changed";

export type Changed = { interviewId: string; via: InterviewVia; changed: ChangedField[]; added: number; removed: number; emailed: boolean; meetPending: boolean };
type ChangePrepared = Changed & { applicationId: string; queued: QueuedSystemMessage | null; staffSends: StaffSend[] };

const SIGNIFICANT: ChangedField[] = ["time", "length", "place", "interviewers"];

/**
 * E14-REQ-20: changes a Scheduled, not yet ended interview. The `interview` row is locked first, then the interviewers'
 * advisory locks (old and new). The database is written, the candidate's email is queued, and last the Google event is
 * patched (`sendUpdates=all`, or `none` for a quiet title or note change), so a Google failure saves nothing. A `.ics`
 * interview raises `sequence` once and emails new files after the commit. Nothing here emails from a change made in Google.
 */
export async function changeInterview(actor: Actor | null, interviewId: string, raw: unknown): Promise<ActionResult<Changed>> {
  const record = { type: "interview", id: interviewId };
  const refused = await permissionFirst<Changed>(actor, "message.send", CHANGE_ACTION, record);
  if (refused) return refused;
  const now = new Date();
  try {
    const prepared = await withAccess<ChangePrepared | null>(
      actor,
      {
        permission: "message.send",
        action: CHANGE_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, via: r.via, changed: r.changed, added: r.added, removed: r.removed, emailed: r.emailed }),
      },
      async (tx, a) => {
        const row = await lockInterviewTx(tx, interviewId);
        if (!row) return null;
        const via = row.via;
        if (row.status !== "scheduled" || !via || !row.startsAt || row.startsAt.getTime() + row.lengthMinutes * 60_000 <= now.getTime()) {
          throw new HiringInputError("gone", INTERVIEW_GONE);
        }
        const applicationId = row.applicationId;
        await assertNotArchivedTx(tx, applicationId);
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        if (context.outcome) throw new HiringInputError("closed", INTERVIEW_CHANGE_CLOSED);
        const parsed = parseInterviewChange(raw, now, { via, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes });
        if (!parsed.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", parsed.errors);
        const input = parsed.value;

        const calendar = await calendarStateTx(tx);
        if (via === "google") {
          if (calendar.reconnectNeeded) throw new HiringInputError("google_reconnect", INTERVIEW_NEEDS_RECONNECT);
          if (!calendar.connected) throw new HiringInputError("google_disconnected", INTERVIEW_NOT_CONNECTED);
        } else if (input.placeKind === "meet") {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { placeKind: "Google Meet needs the connected calendar. Choose another place for email invites." });
        }

        const ownerId = row.calendarOwnerId ?? row.scheduledBy;
        const oldIds = await interviewerIdsTx(tx, interviewId);
        const interviewerIds = [...new Set([...input.interviewerIds, ownerId])].sort();
        const everyone = await staffByIdsTx(tx, interviewerIds);
        const active = new Set((await staffByIdsTx(tx, interviewerIds, { activeOnly: true })).map((s) => s.id));
        const known = new Set(everyone.map((s) => s.id));
        // Someone already on the interview stays valid even if since deactivated; a new one must be active staff.
        if (interviewerIds.some((id) => !known.has(id) || !(oldIds.includes(id) || id === ownerId || active.has(id)))) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
        }
        await lockInterviewersTx(tx, [...oldIds, ...interviewerIds]);

        if (row.startsAt.getTime() !== input.startsAt.getTime()) {
          const [twin] = await tx
            .select({ id: interview.id })
            .from(interview)
            .where(and(eq(interview.applicationId, applicationId), eq(interview.status, "scheduled"), eq(interview.startsAt, input.startsAt), sql`${interview.id} <> ${interviewId}::uuid`))
            .limit(1);
          if (twin) throw new HiringInputError("duplicate", "An interview is already booked for this candidate at that time.");
        }

        const diff = diffInterview(
          { title: row.title, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes, placeKind: row.placeKind, place: row.place, note: row.note, interviewerIds: oldIds },
          { title: input.title, startsAt: input.startsAt, lengthMinutes: input.lengthMinutes, placeKind: input.placeKind, place: input.place, note: input.note, interviewerIds },
        );
        const base: ChangePrepared = { interviewId, applicationId, via, changed: diff.fields, added: diff.added.length, removed: diff.removed.length, emailed: false, meetPending: false, queued: null, staffSends: [] };
        // Epic 16 story 6: the interviewers' notes are staff-only, so changing them alone tells nobody.
        if (diff.fields.length === 0) {
          if (row.interviewerNote !== input.interviewerNote) {
            await tx.update(interview).set({ interviewerNote: input.interviewerNote, updatedAt: now }).where(eq(interview.id, interviewId));
          }
          return base;
        }

        const loud = diff.fields.some((f) => SIGNIFICANT.includes(f)) || input.notify;
        const timeMoved = diff.fields.includes("time") || diff.fields.includes("length");
        const [scheduler] = await staffByIdsTx(tx, [a.userId]);
        const endsAt = new Date(input.startsAt.getTime() + input.lengthMinutes * 60_000);
        const oldEnd = new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000);
        const baseUrl = appBaseUrl();
        const facts: InterviewFacts = {
          title: input.title,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: input.startsAt,
          lengthMinutes: input.lengthMinutes,
          placeKind: input.placeKind,
          place: input.placeKind === "meet" ? null : input.place,
          meetUrl: null,
          note: input.note,
        };
        const sequence = via === "ics" && loud ? row.sequence + 1 : row.sequence;
        const icalUid = row.icalUid ?? icalUidFor(interviewId);
        let meetUrl = input.placeKind === "meet" ? row.meetUrl : null;
        let finalSequence = sequence;
        let meetPending = false;

        await updateInterviewTx(tx, interviewId, input, { sequence, meetUrl, interviewerIds });

        let queued: QueuedSystemMessage | null = null;
        const staffSends: StaffSend[] = [];
        const names = everyone.map((s) => s.name);
        const organizer = addressOf(process.env.EMAIL_FROM ?? "");
        const invite = (method: InviteMethod, email: string, name: string, start: Date, end: Date): string =>
          buildInvite({
            method,
            uid: icalUid,
            sequence,
            stamp: now,
            start,
            end,
            summary: interviewSummary(facts),
            location: locationText({ ...facts, meetUrl }),
            description: eventDescription(facts, baseUrl),
            organizerEmail: organizer,
            attendeeEmail: email,
            attendeeName: name,
          });
        if (loud && context.email) {
          const mail = candidateChangedEmail(
            {
              ...facts,
              meetUrl,
              firstName: firstNameOf(context.personName),
              interviewerNames: names,
              schedulerFirstName: firstNameOf(scheduler?.name ?? a.name),
              via,
              ownerEmail: calendar.googleEmail,
              base: baseUrl,
              was: timeMoved ? { startsAt: row.startsAt, lengthMinutes: row.lengthMinutes } : null,
            },
            await automaticTemplateTx(tx, timeMoved ? "interview_moved" : "interview_changed"),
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
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: invite("REQUEST", context.email, context.personName, input.startsAt, endsAt), contentType: icsContentType("REQUEST") }] } : {}),
            },
          );
        }
        if (via === "ics" && loud) {
          const staffBase = staffBaseUrl();
          const profileUrl = staffBase ? `${staffBase}/roles/${context.roleId}/applications/${applicationId}` : null;
          const staffFacts = { ...facts, schedulerName: scheduler?.name ?? a.name, profileUrl };
          const remainingChanged = diff.fields.some((f) => f !== "interviewers");
          for (const s of everyone.filter((p) => p.hiring)) {
            if (diff.added.includes(s.id)) {
              const mail = staffInterviewEmail(staffFacts);
              staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("REQUEST", s.email, s.name, input.startsAt, endsAt), method: "REQUEST" });
            } else if (remainingChanged) {
              const mail = staffChangedEmail(staffFacts);
              staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("REQUEST", s.email, s.name, input.startsAt, endsAt), method: "REQUEST" });
            }
          }
          const gone = await staffByIdsTx(tx, diff.removed);
          for (const s of gone.filter((p) => p.hiring)) {
            const mail = staffCancelledEmail({ schedulerName: scheduler?.name ?? a.name, candidateName: context.personName, roleTitle: context.roleTitle, startsAt: row.startsAt, removedOnly: true });
            staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("CANCEL", s.email, s.name, row.startsAt, oldEnd), method: "CANCEL" });
          }
        }

        if (via === "google" && row.googleEventId) {
          const meet = input.placeKind === "meet" ? (row.placeKind === "meet" ? "keep" : "add") : row.placeKind === "meet" ? "remove" : "keep";
          try {
            const before = await staffByIdsTx(tx, oldIds);
            if (before.some((s) => !s.hiring && s.id !== ownerId)) {
              const was = { ...facts, title: row.title, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes, placeKind: row.placeKind, place: row.place, meetUrl: row.meetUrl, note: row.note };
              await dropSilently(row.googleEventId, was, baseUrl, [context.email, ...before.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)]);
            }
            const patched = await patchEvent(row.googleEventId, {
              summary: interviewSummary(facts),
              description: eventDescription(facts, baseUrl),
              location: locationText({ placeKind: input.placeKind, place: input.place, meetUrl: null }),
              start: input.startsAt,
              end: endsAt,
              attendees: [context.email, ...everyone.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)].filter((e): e is string => Boolean(e)),
              meet,
              requestId: `${row.googleEventId}-${row.sequence + 1}`,
              sendUpdates: loud ? "all" : "none",
            });
            finalSequence = patched.sequence;
            if (meet === "add") {
              meetUrl = patched.meetUrl;
              meetPending = !patched.meetUrl;
            }
            if (meet !== "keep" || patched.sequence !== sequence) {
              await updateInterviewTx(tx, interviewId, input, { sequence: finalSequence, meetUrl, interviewerIds });
            }
          } catch (error) {
            googleFailure(error, INTERVIEW_NEEDS_RECONNECT);
          }
        }
        return { ...base, emailed: loud, meetPending, queued, staffSends };
      },
    );
    if (!prepared) return fail("not_found", "This interview isn't available.");
    if (prepared.queued) sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId: id, via, changed, added, removed, emailed, meetPending } = prepared;
    return ok({ interviewId: id, via, changed, added, removed, emailed, meetPending });
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}
