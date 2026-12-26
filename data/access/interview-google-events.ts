// Changes to events on the church's Google calendar that more than one interview operation makes.

import {
  eventDescription,
  interviewSummary,
  locationText,
  type InterviewFacts,
} from "@/data/comms/interview-emails/event-words";
import { HiringInputError } from "@/data/hiring/errors";
import { getDb } from "@/data/platform/db";
import { deleteEvent, patchEvent } from "@/data/platform/google-calendar/events";
import { googleErrorKind, GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { calendarStateTx } from "./interview-calendar-state";
import { INTERVIEW_EVENT_GONE, GOOGLE_DIDNT_RESPOND } from "./interview-refusals";

/**
 * Story 19.1: takes anyone who has lost hiring access off the Google event without telling anybody, before a change or
 * a cancel that Google would otherwise email them about. The event itself is unchanged.
 */
export async function dropSilently(eventId: string, facts: InterviewFacts, base: string | null, attendees: (string | null)[]): Promise<void> {
  await patchEvent(eventId, {
    summary: interviewSummary(facts),
    description: eventDescription(facts, base),
    location: locationText({ ...facts, meetUrl: null }),
    start: facts.startsAt,
    end: new Date(facts.startsAt.getTime() + facts.lengthMinutes * 60_000),
    attendees: attendees.filter((e): e is string => Boolean(e)),
    meet: "keep",
    requestId: `${eventId}-drop`,
    sendUpdates: "none",
  });
}

// ---------------------------------------------------------------------------
// Purge and delete candidate (E14-REQ-19)

/**
 * After a purge or a delete-candidate commits: deletes each future Google event
 * with `sendUpdates=none`, so nobody is notified (cancelling an interview is the
 * way to tell people), when a calendar is connected. A failure is logged
 * (`interview.google_delete_failed`, the error's kind only) and never thrown.
 */
export async function deleteGoogleEventsAfterCommit(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  let connected = false;
  try {
    connected = (await calendarStateTx(getDb())).connected;
  } catch (error) {
    const kind = googleErrorKind(error);
    console.error("interview.google_delete_failed", { kind });
    return;
  }
  if (!connected) return;
  for (const id of eventIds) {
    try {
      await deleteEvent(id, "none");
    } catch (error) {
      const kind = googleErrorKind(error);
      console.error("interview.google_delete_failed", { kind });
    }
  }
}

export function googleFailure(error: unknown, reconnectMessage: string): never {
  if (error instanceof GoogleCalendarError) {
    if (error.kind === "invalid_grant") throw new HiringInputError("google_reconnect", reconnectMessage);
    if (error.kind === "not_found") throw new HiringInputError("google_gone", INTERVIEW_EVENT_GONE);
    throw new HiringInputError("google_unavailable", GOOGLE_DIDNT_RESPOND);
  }
  throw error;
}
