// The fake Google's state file, shared by the server and the tests.

import { GOOGLE_SCOPES } from "./scopes";
import { toBase64Url } from "@/data/core/base64url";

const encoder = new TextEncoder();

// ---------------------------------------------------------------------------
// The fake (tests and end-to-end): state in a file, so the server and the test share it

export const FAKE_CODE = "fake-code";
export const FAKE_ACCESS_TOKEN = "fake-access-token-3f9a1c";
export const FAKE_REFRESH_TOKEN = "fake-refresh-token-7b2e4d";
export const FAKE_ROTATED_REFRESH_TOKEN = "fake-refresh-token-rotated-91c5aa";
export const FAKE_EMAIL = "calendar.fake@example.org";
export const FAKE_SELF_CODE = "fake-code-self";
export const FAKE_SELF_REFRESH = "fake-refresh-token-self:";
export const FAKE_SELF_ACCESS = "fake-access-token-self:";
/** An attendee address holding this makes the fake's event calls answer 503 (story 14.2 uses it). */
export const FAKE_FAIL_MARKER = "gcal-fail";

export type FakeCall = { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null };

/** The fake's state file. A test writes the switches; the fake records the calls. */
export type FakeState = {
  /** The Google account the id_token names. */
  email: string;
  /** The scopes the grant returns. */
  scope: string;
  /** Leave the refresh_token out of the grant (no offline access). */
  omitRefreshToken: boolean;
  /** Answer a refresh with a new refresh token (Google rotating it). */
  rotateRefreshToken: boolean;
  /** Every refresh and free/busy answers `invalid_grant` until Reconnect: the token was revoked. */
  revoked: boolean;
  /** How many free/busy calls still answer 503 before one succeeds. */
  freeBusyFailures: number;
  /** The status the revoke call answers with (200 ok). */
  revokeStatus: number;
  /** What free/busy returns. */
  busy: { start: string; end: string }[];
  /** Story 14.2: how many reads of a new Meet event (the insert is the first) still answer `pending` before `success`. */
  meetPendingReads: number;
  /** Story 14.2: the Meet link never becomes ready (the event answers `pending` for good). */
  meetNeverReady: boolean;
  /** Story 14.2: the events the fake holds, by id (the interview id without dashes). */
  events: Record<string, FakeEvent>;
  /** Story 15.1: colleagues by lower-case address. One not listed is readable and free. `revoked` kills their own connection. */
  calendars: Record<string, { busy?: { start: string; end: string }[]; unreadable?: boolean; revoked?: boolean }>;
  calls: FakeCall[];
};

export type FakeEvent = {
  id: string;
  iCalUid: string;
  sequence: number;
  status: "confirmed" | "cancelled";
  start: string;
  end: string;
  meet: boolean;
  meetUrl: string | null;
  /** Story 14.3: the guests the app last sent (the calendar owner is not listed). */
  attendees?: string[];
};

export function freshFakeState(): FakeState {
  return {
    email: FAKE_EMAIL,
    scope: GOOGLE_SCOPES,
    omitRefreshToken: false,
    rotateRefreshToken: false,
    revoked: false,
    freeBusyFailures: 0,
    revokeStatus: 200,
    busy: [],
    meetPendingReads: 0,
    meetNeverReady: false,
    events: {},
    calendars: {},
    calls: [],
  };
}

export function fakeFile(): string {
  return process.env.GOOGLE_FAKE_FILE || ".data/google-fake.json";
}

/** Tokens, codes and id_tokens never reach the fake's record either. */
function redact(values: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!values) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) out[key] = /token|^code$/i.test(key) ? "[token]" : value;
  return out;
}

export async function readFakeState(): Promise<FakeState> {
  const { readFile } = await import("node:fs/promises");
  try {
    return { ...freshFakeState(), ...(JSON.parse(await readFile(/*turbopackIgnore: true*/ fakeFile(), "utf8")) as Partial<FakeState>) };
  } catch {
    return freshFakeState();
  }
}

export async function writeFakeState(state: FakeState): Promise<void> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { dirname } = await import("node:path");
  const file = fakeFile();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(state, null, 2));
}

/** True when a fake event call must fail: one of the attendee addresses holds the marker. */
export function fakeShouldFail(attendees: string[]): boolean {
  return attendees.some((address) => address.toLowerCase().includes(FAKE_FAIL_MARKER));
}

export async function fakeIdToken(email: string): Promise<string> {
  const part = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  return `${part({ alg: "none" })}.${part({ email, email_verified: true })}.fake-signature`;
}

/** Reads the state, lets `step` answer or throw, and always saves the call it recorded. */
export async function withFake<T>(call: FakeCall, step: (state: FakeState) => T | Promise<T>): Promise<T> {
  const state = await readFakeState();
  state.calls.push({ ...call, body: redact(call.body) });
  try {
    return await step(state);
  } finally {
    await writeFakeState(state);
  }
}
