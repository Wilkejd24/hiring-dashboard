// The calls the app makes to Google, as types that the real and the fake transport both implement.

/**
 * Epic 14, story 14.1: the one folder that talks to Google (E14-REQ-02..05,
 * D14-1, D14-4). Plain `fetch`, no SDK. Callers never see a response body:
 * every failure is a `GoogleCalendarError` of one of four kinds, holding no
 * token, code or text from Google, so nothing here can reach a log or the
 * audit (INV-9, INV-10).
 *
 * Access tokens are fetched for each use and never stored. The refresh token is
 * sealed in `calendar_connection` (data/platform/secret-box.ts). Tests swap the
 * transport with `setGoogleCalendarServiceForTests`; the end-to-end server sets
 * `GOOGLE_CALENDAR_TRANSPORT=fake` (a file-backed fake that never calls
 * Google). Never set that on a deployed Worker.
 */

// ---------------------------------------------------------------------------
// The transport: one call to Google, no retry. The real one, and a fake for tests.

export type TokenGrant = { accessToken: string; refreshToken?: string; scope: string; idToken?: string };
export type BusyBlock = { start: Date; end: Date };

/** Story 14.2: what the app asks Google to create. `id` is the interview id without dashes, so a retried insert cannot make a second event. */
export type EventInput = {
  id: string;
  summary: string;
  description: string;
  location?: string | null;
  start: Date;
  end: Date;
  /** Everyone invited except the calendar owner (Google adds the owner as organizer). */
  attendees: string[];
  /** Ask Google for a Meet link (`conferenceData.createRequest`, type `hangoutsMeet`, `requestId` = `id`). */
  meet: boolean;
};

export type MeetStatus = "pending" | "success" | "failure";

/** What the app reads back from Google about an event. */
export type GoogleEvent = {
  id: string;
  iCalUid: string;
  sequence: number;
  status: "confirmed" | "tentative" | "cancelled";
  start: Date;
  end: Date;
  meetUrl: string | null;
  /** `null` when the event has no Meet request. */
  meetStatus: MeetStatus | null;
};

export type SendUpdates = "all" | "none";

/** Story 14.3: what the app asks Google to change on an event (`events.patch`). The full attendee list replaces the old one. */
export type EventPatch = {
  summary: string;
  description: string;
  location: string | null;
  start: Date;
  end: Date;
  /** Everyone invited except the calendar owner. A person left out is dropped by Google. */
  attendees: string[];
  /** `add` asks for a Meet link (`createRequest`), `remove` clears `conferenceData`, `keep` leaves it. */
  meet: "keep" | "add" | "remove";
  /** A fresh id for the Meet request when `meet` is `add`. */
  requestId: string;
  sendUpdates: SendUpdates;
};

export interface GoogleTransport {
  authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string; self?: boolean }): Promise<string>;
  exchangeCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<TokenGrant>;
  refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken?: string }>;
  freeBusy(accessToken: string, range: { timeMin: string; timeMax: string }): Promise<{ start: string; end: string }[]>;
  /** Story 15.1: busy blocks for several calendars; null for one Google won't show. */
  freeBusyCalendars(accessToken: string, range: { timeMin: string; timeMax: string }, ids: string[]): Promise<Record<string, { start: string; end: string }[] | null>>;
  revoke(token: string): Promise<void>;
  insertEvent(accessToken: string, event: EventInput): Promise<GoogleEvent>;
  getEvent(accessToken: string, eventId: string): Promise<GoogleEvent>;
  patchEvent(accessToken: string, eventId: string, patch: EventPatch): Promise<GoogleEvent>;
  deleteEvent(accessToken: string, eventId: string, sendUpdates: SendUpdates): Promise<void>;
}
