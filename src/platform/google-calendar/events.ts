// Creates, changes, reads and deletes events on the church calendar.

import type { EventInput, GoogleEvent, EventPatch, SendUpdates } from "./transport";
import { accessToken } from "./church-connection";
import { withRetry, transport } from "./retrying-transport";
import { GoogleCalendarError } from "./errors";

let meetPollMs = 2000;
/** 5 reads, 2 seconds apart: the 10 seconds E14-REQ-14 allows for a Meet link. */
const MEET_POLLS = 5;

/** Tests shorten the 2-second wait between Meet reads. */
export function setMeetPollMsForTests(ms: number | null): void {
  meetPollMs = ms ?? 2000;
}

/**
 * E14-REQ-14: creates the event on the connected primary calendar with
 * `conferenceDataVersion=1` and `sendUpdates=all`, so Google invites everyone.
 * The event id makes a retry safe. While a requested Meet link is `pending` the
 * event is read again every 2 seconds, for up to 10 seconds; a link still not
 * ready then is returned as `pending` (story 14.3's sync fills it in).
 */
export async function insertEvent(event: EventInput): Promise<GoogleEvent> {
  const token = await accessToken();
  const created = await withRetry(() => transport().insertEvent(token, event));
  return settleMeet(token, event.id, created);
}

/** Reads a new Meet event again while its link is `pending`: every 2 seconds, up to 5 times. */
async function settleMeet(token: string, eventId: string, first: GoogleEvent): Promise<GoogleEvent> {
  let current = first;
  for (let polls = 0; current.meetStatus === "pending" && polls < MEET_POLLS; polls++) {
    await new Promise((resolve) => setTimeout(resolve, meetPollMs));
    try {
      current = await withRetry(() => transport().getEvent(token, eventId));
    } catch (caught) {
      // The event exists; a failed read only means the link is not known yet.
      if (caught instanceof GoogleCalendarError && caught.kind === "invalid_grant") throw caught;
      break;
    }
  }
  return current;
}

/**
 * Story 14.3 (E14-REQ-20): `events.patch` on the connected primary calendar with `conferenceDataVersion=1`. Google
 * tells the guests when `sendUpdates` is `all`. A Meet link asked for with `meet: "add"` is waited for like a new
 * event's. `not_found` (the event is gone) and the other kinds are thrown for the caller.
 */
export async function patchEvent(eventId: string, patch: EventPatch): Promise<GoogleEvent> {
  const token = await accessToken();
  const updated = await withRetry(() => transport().patchEvent(token, eventId, patch));
  return patch.meet === "add" ? settleMeet(token, eventId, updated) : updated;
}

/**
 * Story 14.3 (E14-REQ-23): one access token for a whole run, and a reader that answers the event, or null when it is
 * gone (404 or 410). Other failures are thrown, `invalid_grant` included (the token call also marks Reconnect needed).
 */
export async function openEventReader(): Promise<(eventId: string) => Promise<GoogleEvent | null>> {
  const token = await accessToken();
  return async (eventId) => {
    try {
      return await withRetry(() => transport().getEvent(token, eventId));
    } catch (caught) {
      if (caught instanceof GoogleCalendarError && caught.kind === "not_found") return null;
      throw caught;
    }
  };
}

/** One event from the connected primary calendar. `not_found` when it is gone. */
export async function getEvent(eventId: string): Promise<GoogleEvent> {
  const token = await accessToken();
  return withRetry(() => transport().getEvent(token, eventId));
}

/** Deletes an event. One already gone (`not_found`) counts as deleted. */
export async function deleteEvent(eventId: string, sendUpdates: SendUpdates): Promise<void> {
  const token = await accessToken();
  try {
    await withRetry(() => transport().deleteEvent(token, eventId, sendUpdates));
  } catch (caught) {
    if (caught instanceof GoogleCalendarError && caught.kind === "not_found") return;
    throw caught;
  }
}
