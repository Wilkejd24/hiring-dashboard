// Books an interview.

import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { withAccess, type Actor, type UserActor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { staffBaseUrl } from "@/data/core/addresses";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType } from "@/data/comms/ics";
import {
  appBaseUrl,
  eventDescription,
  interviewSummary,
  locationText,
  type InterviewFacts,
} from "@/data/comms/interview-emails/event-words";
import { candidateInterviewEmail } from "@/data/comms/interview-emails/to-candidate";
import { staffInterviewEmail } from "@/data/comms/interview-emails/to-staff";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/data/comms/messages/system-send";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { HiringInputError } from "@/data/hiring/errors";
import { lockInterviewersTx, staffByIdsTx } from "@/data/hiring/interview-staff";
import { eventIdOf, insertInterviewTx, interviewContextTx } from "@/data/hiring/interviews";
import { parseInterviewInput, type InterviewVia, type PlaceKind } from "@/data/hiring/interview-input";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { interviewTypeLabel } from "@/data/hiring/scheduling-settings";
import { interview } from "@/data/hiring/schema";
import { overlapsBusy } from "@/data/hiring/slots";
import { runAfterResponse } from "@/data/http/after-response";
import { scheduledBusyTx } from "@/data/hiring/interview-offers";
import { calendarsOf, teamBusy } from "./team-availability";
import { deleteEvent, insertEvent } from "@/data/platform/google-calendar/events";
import { googleErrorKind, GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { type StaffSend, icalUidFor, sendStaffInvites } from "./interview-invites";
import { APPLICATION_NOT_FOUND, INTERVIEW_CLOSED, INTERVIEW_NO_EMAIL, INTERVIEW_BUSY, GOOGLE_NEEDS_RECONNECT, GOOGLE_DIDNT_RESPOND } from "./interview-refusals";
import { calendarStateTx } from "./interview-calendar-state";
import { firstNameOf } from "@/data/core/first-name";

const BOOK_ACTION = "interview.scheduled";

// ---------------------------------------------------------------------------
// Book (E14-REQ-14, 15, 16)

export type Booked = { interviewId: string; via: InterviewVia; placeKind: PlaceKind; interviewerCount: number; meetPending: boolean };

type Prepared = Booked & { queued: QueuedSystemMessage; staffSends: StaffSend[] };

/**
 * E14-REQ-14..16: books an interview. The Google path takes the interviewers'
 * advisory locks, re-reads free/busy, creates the event (Google invites
 * everyone), saves the interview and queues the candidate's "Your interview is
 * booked" in one transaction; a failed save deletes the event. The `.ics` path
 * (not connected, or chosen after Google failed) saves, queues the candidate's
 * email with its `invite.ics` and, after the commit, emails each staff
 * interviewer their own file. Nothing is saved when Google fails.
 */
export async function bookInterview(actor: Actor | null, applicationId: string, raw: unknown): Promise<ActionResult<Booked>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<Booked>(actor, "message.send", BOOK_ACTION, record);
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const now = new Date();
  const parsed = parseInterviewInput(raw, now);
  if (!parsed.ok) return fail("invalid_input", "Check the highlighted fields.", parsed.errors);
  const input = parsed.value;
  // Set before the Google insert: any later failure (the commit, the audit row, a lost answer) takes the event back.
  const made: { eventId: string | null } = { eventId: null };
  try {
    const prepared = await withAccess<Prepared | null>(
      actor,
      {
        permission: "message.send",
        action: BOOK_ACTION,
        record: { type: "interview", id: (r) => r.interviewId },
        details: (r) => ({ applicationId, via: r.via, placeKind: r.placeKind, interviewerCount: r.interviewerCount }),
      },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        if (context.outcome) throw new HiringInputError("closed", INTERVIEW_CLOSED);
        if (!context.email) throw new HiringInputError("no_email", INTERVIEW_NO_EMAIL);

        const typeName = input.typeId ? interviewTypeLabel(input.typeId) : null;
        if (input.typeId && !typeName) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { typeId: "Choose Phone, Video or In person." });
        const calendar = await calendarStateTx(tx);
        const via: InterviewVia = input.mode === "google" && calendar.connected ? "google" : "ics";
        if (via === "ics" && input.placeKind === "meet") {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { placeKind: "Google Meet needs the connected calendar. Choose another place for email invites." });
        }
        const ownerId = via === "google" && calendar.ownerId ? calendar.ownerId : a.userId;
        const interviewerIds = [...new Set([...input.interviewerIds, ownerId])];
        const interviewers = await staffByIdsTx(tx, interviewerIds);
        // Chosen interviewers must be active staff; the calendar owner (or the scheduler) is always in.
        const active = new Set((await staffByIdsTx(tx, input.interviewerIds, { activeOnly: true })).map((s) => s.id));
        const known = new Set(interviewers.filter((s) => s.id === ownerId || active.has(s.id)).map((s) => s.id));
        if (interviewerIds.some((id) => !known.has(id))) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
        }
        const [scheduler] = await staffByIdsTx(tx, [a.userId]);

        // E14-REQ-14: one lock per interviewer, in id order, held until this transaction ends.
        await lockInterviewersTx(tx, interviewerIds);

        // The same start twice for one application is a double click or a retry after a lost answer.
        const [twin] = await tx
          .select({ id: interview.id })
          .from(interview)
          .where(and(eq(interview.applicationId, applicationId), eq(interview.status, "scheduled"), eq(interview.startsAt, input.startsAt)))
          .limit(1);
        if (twin) throw new HiringInputError("duplicate", "An interview is already booked for this candidate at that time.");

        const interviewId = uuidv7();
        const endsAt = new Date(input.startsAt.getTime() + input.lengthMinutes * 60_000);
        const base = appBaseUrl();
        const staffBase = staffBaseUrl();
        const facts: InterviewFacts = {
          title: input.title,
          typeName,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: input.startsAt,
          lengthMinutes: input.lengthMinutes,
          placeKind: input.placeKind,
          place: input.place,
          meetUrl: null,
          note: input.note,
        };
        const interviewerNames = interviewers.map((s) => s.name);
        let meetUrl: string | null = null;
        let googleEventId: string | null = null;
        let icalUid = icalUidFor(interviewId);
        let sequence = 0;

        if (via === "google") {
          googleEventId = eventIdOf(interviewId);
          made.eventId = googleEventId;
          try {
            if (!input.force) {
              // E15-REQ-01, 03: every interviewer free, and an unreadable calendar is named, never assumed free.
              const team = await teamBusy(tx, interviewerIds, input.startsAt, endsAt);
              if (overlapsBusy(input.startsAt, endsAt, team.owner)) throw new HiringInputError("busy", INTERVIEW_BUSY);
              if (team.unreadable.length > 0) throw new HiringInputError("busy", `Couldn't read ${calendarsOf(team.unreadable)}.`);
              if (overlapsBusy(input.startsAt, endsAt, team.others)) throw new HiringInputError("busy", `${team.busyNames.join(" and ")} is busy then.`);
              const held = await scheduledBusyTx(tx, interviewerIds, input.startsAt, endsAt, null, true);
              if (held.length > 0) throw new HiringInputError("busy", "Another candidate is holding that time.");
            }
            const created = await insertEvent({
              id: googleEventId,
              summary: interviewSummary(facts),
              description: eventDescription(facts, base),
              location: locationText({ placeKind: input.placeKind, place: input.place, meetUrl: null }),
              start: input.startsAt,
              end: endsAt,
              attendees: [context.email, ...interviewers.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)],
              meet: input.placeKind === "meet",
            });
            meetUrl = created.meetUrl;
            icalUid = created.iCalUid;
            sequence = created.sequence;
          } catch (error) {
            if (error instanceof GoogleCalendarError) {
              throw new HiringInputError(error.kind === "invalid_grant" ? "google_reconnect" : "google_unavailable", error.kind === "invalid_grant" ? GOOGLE_NEEDS_RECONNECT : GOOGLE_DIDNT_RESPOND);
            }
            throw error;
          }
        }

        try {
          await insertInterviewTx(tx, {
            id: interviewId,
            applicationId,
            input,
            typeName,
            via,
            scheduledBy: a.userId,
            calendarOwnerId: via === "google" ? ownerId : null,
            googleEventId,
            icalUid,
            sequence,
            meetUrl,
            interviewerIds,
          });
          const withLink: InterviewFacts = { ...facts, meetUrl };
          const email = candidateInterviewEmail(
            {
              ...withLink,
              firstName: firstNameOf(context.personName),
              interviewerNames,
              schedulerFirstName: firstNameOf(scheduler?.name ?? a.name),
              via,
              ownerEmail: calendar.googleEmail,
              base,
            },
            await automaticTemplateTx(tx, "interview_booked"),
          );
          const organizer = addressOf(process.env.EMAIL_FROM ?? "");
          const invite = (attendeeEmail: string, attendeeName: string): string =>
            buildInvite({
              method: "REQUEST",
              uid: icalUid,
              sequence,
              stamp: now,
              start: input.startsAt,
              end: endsAt,
              summary: interviewSummary(facts),
              location: locationText(withLink),
              description: eventDescription(facts, base),
              organizerEmail: organizer,
              attendeeEmail,
              attendeeName,
            });
          const queued = await queueSystemMessageTx(
            tx,
            { kind: "system", job: "comms" },
            {
              applicationId,
              kind: "interview",
              subject: email.subject,
              body: email.body,
              replyTo: scheduler?.email ?? a.email,
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: invite(context.email, context.personName), contentType: icsContentType("REQUEST") }] } : {}),
            },
          );
          if (!queued) throw new HiringInputError("no_email", INTERVIEW_NO_EMAIL);
          const staffSends: StaffSend[] =
            via === "ics"
              ? interviewers.filter((s) => s.hiring).map((s) => {
                  const mail = staffInterviewEmail({
                    ...withLink,
                    schedulerName: scheduler?.name ?? a.name,
                    profileUrl: staffBase ? `${staffBase}/roles/${context.roleId}/applications/${applicationId}` : null,
                  });
                  return { email: s.email, subject: mail.subject, body: mail.body, invite: invite(s.email, s.name) };
                })
              : [];
          return {
            interviewId,
            via,
            placeKind: input.placeKind,
            interviewerCount: interviewerIds.length,
            meetPending: via === "google" && input.placeKind === "meet" && !meetUrl,
            queued,
            staffSends,
          };
        } catch (error) {
          // The event was made but the save failed: take it back, without telling anyone (E14-REQ-14).
          if (googleEventId) {
            try {
              await deleteEvent(googleEventId, "none");
            } catch (inner) {
              const kind = googleErrorKind(inner);
              console.error("interview.google_delete_failed", { kind });
            }
          }
          throw error;
        }
      },
    );
    if (!prepared) return fail("not_found", APPLICATION_NOT_FOUND);
    sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId, via, placeKind, interviewerCount, meetPending } = prepared;
    return ok({ interviewId, via, placeKind, interviewerCount, meetPending });
  } catch (error) {
    if (made.eventId) {
      try {
        await deleteEvent(made.eventId, "none");
      } catch (inner) {
        const kind = googleErrorKind(inner);
        console.error("interview.google_delete_failed", { kind });
      }
    }
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}
