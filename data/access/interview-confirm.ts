import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { withAccess, type Actor } from "./index";
import { sendAfterResponse } from "./applicant";
import { calendarStateTx, icalUidFor } from "./interviews";
import { hiringResult, permissionFirst } from "./roles";
import { staffBaseUrl } from "@/data/core/addresses";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType } from "@/data/comms/ics";
import { appBaseUrl, eventDescription, interviewSummary, locationText, type InterviewFacts } from "@/data/comms/interview-emails/event-words";
import { candidateInterviewEmail } from "@/data/comms/interview-emails/to-candidate";
import { staffInterviewEmail } from "@/data/comms/interview-emails/to-staff";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/data/comms/messages/system-send";
import { answersTx, requiredInterviewersTx } from "@/data/hiring/interview-answers";
import { type ConfirmClaims } from "@/data/hiring/confirm-token";
import { HiringInputError } from "@/data/hiring/errors";
import { eventIdOf, interviewContextTx } from "@/data/hiring/interviews";
import { lockInterviewersTx, staffByIdsTx } from "@/data/hiring/interview-staff";
import { lockInterviewTx, offeredInterviewsTx, scheduledBusyTx } from "@/data/hiring/interview-offers";
import { readSchedulingSettingsTx } from "@/data/hiring/scheduling-settings";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { touchesBusy } from "@/data/hiring/slots";
import { runAfterResponse } from "@/data/http/after-response";
import { teamBusy } from "./team-availability";
import { deleteEvent, insertEvent } from "@/data/platform/google-calendar/events";
import { googleErrorKind, GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { type StaffSend, sendStaffInvites } from "./interview-staff-invites";
import { firstNameOf } from "@/data/core/first-name";

/**
 * Epic 14, story 14.5: staff confirm a candidate's requested time (the hiring manager's decision: the
 * candidate asks, a person checks every calendar and confirms). Confirming books exactly as story 2's Book:
 * a Google event with Meet and Google's invites, or emailed `.ics` files, then "Your interview is booked" to the
 * candidate. It needs `message.send`. Before booking it re-reads free/busy and the interviewers' other interviews
 * and WARNS when the time is now busy (it never blocks: the hiring manager checks other calendars by hand). It runs
 * under the interview row lock and the interviewers' advisory locks, like Book. IF Google fails the interview is
 * booked by `.ics` and `fallback_at` is set. Audit `interview.confirmed` (ids, enums, counts only).
 */

export const REQUEST_GONE = "This request was already confirmed, changed or withdrawn.";
export const REQUEST_PASSED = "The requested time has passed. Offer other times.";

export const BACKUP_BY_ANSWER = "With more than one interviewer, the backup is asked about when someone says the first choice doesn't work.";

export type Confirmed = {
  interviewId: string;
  applicationId: string;
  roleId: string;
  startsAt: string;
  via: "google" | "ics";
  /** The hiring manager or another interviewer has something at that time. */
  busyWarning: boolean;
  /** Story 15.1: interviewers whose calendar couldn't be read (they were not assumed free). */
  unreadable: string[];
  fallback: boolean;
};

type Prepared = Confirmed & { queued: QueuedSystemMessage; staffSends: StaffSend[] };

/**
 * Confirms the requested time of one interview. With `claims` (the email's token) the request must still be
 * the very one the token was made for (same time and moment of the request, sent to this user), else nothing
 * is booked.
 */
export async function confirmRequestedInterview(actor: Actor | null, interviewId: string, options: { claims?: ConfirmClaims; source: "card" | "email"; which?: "backup"; asInterviewer?: boolean }, now: Date = new Date()): Promise<ActionResult<Confirmed>> {
  // Story 15.3: the last interviewer to confirm books, without message.send; the everyone-confirmed check below is what lets them.
  const permission = options.asInterviewer ? "candidate.view" : "message.send";
  const refused = await permissionFirst<Confirmed>(actor, permission, "interview.confirmed", { type: "interview", id: interviewId });
  if (refused) return refused;
  const made: { eventId: string | null } = { eventId: null };
  try {
    const prepared = await withAccess<Prepared | null>(
      actor,
      {
        permission,
        action: "interview.confirmed",
        record: { type: "interview", id: (r) => r.interviewId },
        details: (r) => ({ applicationId: r.applicationId, via: r.via, fallback: r.fallback, busyWarning: r.busyWarning, source: options.source }),
      },
      async (tx, a) => {
        const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
        if (!found) return null;
        const row = await lockInterviewTx(tx, found.applicationId, interviewId);
        if (!row || row.status !== "requested" || !row.requestedStartsAt || !row.requestedAt) throw new HiringInputError("not_requested", REQUEST_GONE);
        const claims = options.claims;
        if (claims && (claims.i !== interviewId || claims.t !== row.requestedStartsAt.getTime() || claims.r !== row.requestedAt.getTime() || claims.u !== a.userId)) {
          throw new HiringInputError("not_requested", REQUEST_GONE);
        }
        // E15-REQ-10: the scheduler may book the candidate's backup instead of the first choice.
        const startsAt = options.which === "backup" ? row.backupStartsAt : row.requestedStartsAt;
        if (!startsAt) throw new HiringInputError("not_requested", REQUEST_GONE);
        if (startsAt.getTime() <= now.getTime()) throw new HiringInputError("passed", REQUEST_PASSED);
        const [offer] = await offeredInterviewsTx(tx, found.applicationId, interviewId);
        const context = await interviewContextTx(tx, found.applicationId);
        if (!offer || !context) throw new HiringInputError("not_requested", REQUEST_GONE);
        if (context.outcome) throw new HiringInputError("closed", "This application has an outcome, so an interview can't be scheduled.");
        const settings = await readSchedulingSettingsTx(tx);
        const calendar = await calendarStateTx(tx);

        const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
        const interviewerIds = [...new Set([...offer.interviewerIds, ownerId])];
        await lockInterviewersTx(tx, interviewerIds);

        // E15-REQ-20: with two or more people on it, it books only when each has confirmed this very request.
        const required = await requiredInterviewersTx(tx, offer, ownerId);
        if (required.length >= 2) {
          if (options.which === "backup") throw new HiringInputError("waiting", BACKUP_BY_ANSWER);
          const answers = await answersTx(tx, interviewId, row.requestedAt);
          const waiting = required.filter((s) => answers.get(s.id) !== "confirmed");
          if (waiting.length > 0) throw new HiringInputError("waiting", `Waiting for ${waiting.map((s) => s.name).join(" and ")} to confirm.`);
        } else if (options.asInterviewer) throw new HiringInputError("not_requested", REQUEST_GONE);

        const endsAt = new Date(startsAt.getTime() + offer.lengthMinutes * 60_000);
        const from = new Date(startsAt.getTime() - settings.bufferMinutes * 60_000);
        const to = new Date(endsAt.getTime() + settings.bufferMinutes * 60_000);
        // The warning: another interview of these staff, or Google's busy blocks. Never a refusal.
        let busyWarning = touchesBusy(startsAt, endsAt, await scheduledBusyTx(tx, interviewerIds, from, to, offer.id), settings.bufferMinutes);
        let googleFailed = false;
        let unreadable: string[] = [];
        if (calendar.connected) {
          try {
            const team = await teamBusy(tx, interviewerIds, from, to);
            unreadable = team.unreadable;
            if (touchesBusy(startsAt, endsAt, [...team.owner, ...team.others], settings.bufferMinutes)) busyWarning = true;
          } catch (error) {
            if (!(error instanceof GoogleCalendarError)) throw error;
            googleFailed = true;
          }
        }

        const activeIds = new Set((await staffByIdsTx(tx, interviewerIds, { activeOnly: true })).map((s) => s.id));
        const interviewers = (await staffByIdsTx(tx, interviewerIds)).filter((s) => activeIds.has(s.id) || s.id === ownerId || s.id === offer.scheduledBy);
        const [scheduler] = await staffByIdsTx(tx, [offer.scheduledBy]);
        const base = appBaseUrl();
        const staffBase = staffBaseUrl();
        const facts: InterviewFacts = {
          title: offer.title,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt,
          lengthMinutes: offer.lengthMinutes,
          placeKind: offer.placeKind,
          place: offer.place,
          meetUrl: null,
          note: offer.note,
        };

        let meetUrl: string | null = null;
        let googleEventId: string | null = null;
        let icalUid = icalUidFor(interviewId);
        let sequence = 0;
        let via: "google" | "ics" = "ics";
        if (calendar.connected && !googleFailed) {
          // A fresh id per attempt: Google refuses to reuse the id of a deleted event.
          const eventId = eventIdOf(uuidv7());
          made.eventId = eventId;
          try {
            const created = await insertEvent({
              id: eventId,
              summary: interviewSummary(facts),
              description: eventDescription(facts, base),
              location: locationText({ placeKind: offer.placeKind, place: offer.place, meetUrl: null }),
              start: startsAt,
              end: endsAt,
              attendees: [context.email ?? "", ...interviewers.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)].filter(Boolean),
              meet: offer.placeKind === "meet",
            });
            meetUrl = created.meetUrl;
            icalUid = created.iCalUid;
            sequence = created.sequence;
            googleEventId = eventId;
            via = "google";
          } catch (error) {
            if (!(error instanceof GoogleCalendarError)) throw error;
            googleFailed = true;
            // The answer may have been lost after Google made the event: take it back, telling nobody.
            try {
              await deleteEvent(eventId, "none");
            } catch (inner) {
              const kind = googleErrorKind(inner);
              console.error("interview.google_delete_failed", { kind });
            }
            made.eventId = null;
          }
        }
        const fallback = calendar.connected && googleFailed;

        const at = new Date();
        await tx
          .update(interview)
          .set({
            status: "scheduled",
            startsAt,
            backupStartsAt: null,
            via,
            googleEventId,
            icalUid,
            sequence,
            meetUrl,
            calendarOwnerId: via === "google" ? ownerId : null,
            fallbackAt: fallback ? at : null,
            updatedAt: at,
          })
          .where(eq(interview.id, interviewId));
        if (!offer.interviewerIds.includes(ownerId)) await tx.insert(interviewInterviewer).values({ interviewId, userId: ownerId, createdAt: at });

        const withLink: InterviewFacts = { ...facts, meetUrl };
        const email = candidateInterviewEmail(
          {
            ...withLink,
            firstName: firstNameOf(context.personName),
            interviewerNames: interviewers.map((s) => s.name),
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
            stamp: at,
            start: startsAt,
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
            applicationId: found.applicationId,
            kind: "interview",
            subject: email.subject,
            body: email.body,
            replyTo: scheduler?.hiring ? scheduler.email : a.email,
            ...(via === "ics" && context.email ? { attachments: [{ filename: ICS_FILENAME, content: invite(context.email, context.personName), contentType: icsContentType("REQUEST") }] } : {}),
          },
        );
        if (!queued) throw new HiringInputError("no_email", "This candidate has no email address, so the interview can't be booked.");
        const staffSends: StaffSend[] =
          via === "ics"
            ? interviewers.filter((s) => s.hiring).map((s) => {
                const mail = staffInterviewEmail({
                  ...withLink,
                  schedulerName: scheduler?.name ?? a.name,
                  profileUrl: staffBase ? `${staffBase}/roles/${context.roleId}/applications/${found.applicationId}` : null,
                });
                return { email: s.email, subject: mail.subject, body: mail.body, invite: invite(s.email, s.name) };
              })
            : [];
        return { interviewId, applicationId: found.applicationId, roleId: context.roleId, startsAt: startsAt.toISOString(), via, busyWarning, unreadable, fallback, queued, staffSends };
      },
    );
    if (!prepared) return fail("not_found", "This interview isn't available.");
    made.eventId = null;
    sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as Extract<Actor, { kind: "user" }>, prepared.interviewId, prepared.staffSends));
    const { queued: _queued, staffSends: _sends, ...confirmed } = prepared;
    void _queued;
    void _sends;
    return ok(confirmed);
  } catch (error) {
    // The Google event was made but the save failed: take it back, telling nobody.
    if (made.eventId) {
      try {
        await deleteEvent(made.eventId, "none");
      } catch (inner) {
        const kind = googleErrorKind(inner);
        console.error("interview.google_delete_failed", { kind });
      }
    }
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long.");
    return hiringResult(error);
  }
}
