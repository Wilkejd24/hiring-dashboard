import { and, eq } from "drizzle-orm";
import { staffUrl } from "@/src/core/addresses";
import { recordAuditEvent } from "@/src/core/audit";
import { CHURCH_TIME_ZONE } from "@/src/core/church-date";
import { calendarConnection, staffCalendarConnection } from "@/src/hiring/schema";
import { getDb } from "./db";
import { isKeyUsable, open, seal } from "./secret-box";

/**
 * Epic 14, story 14.1: the one module that talks to Google (E14-REQ-02..05,
 * D14-1, D14-4). Plain `fetch`, no SDK. Callers never see a response body:
 * every failure is a `GoogleCalendarError` of one of four kinds, holding no
 * token, code or text from Google, so nothing here can reach a log or the
 * audit (INV-9, INV-10).
 *
 * Access tokens are fetched for each use and never stored. The refresh token is
 * sealed in `calendar_connection` (src/platform/secret-box.ts). Tests swap the
 * transport with `setGoogleCalendarServiceForTests`; the end-to-end server sets
 * `GOOGLE_CALENDAR_TRANSPORT=fake` (a file-backed fake that never calls
 * Google). Never set that on a deployed Worker.
 */

/** The one scope list (E14-REQ-02). If Google refuses attendees or Meet under `calendar.events.owned`, this is the one constant to change. */
export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned";
export const REQUIRED_CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.events.owned"] as const;

/** Story 15.1: a staff member connecting their own calendar grants free/busy only. */
export const FREEBUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
export const SELF_SCOPES = `openid email ${FREEBUSY_SCOPE}`;

/** True when the space-separated `granted` scopes (as Google returned them) hold both calendar scopes. */
export function hasRequiredScopes(granted: string): boolean {
  const have = new Set(granted.split(/\s+/).filter(Boolean));
  return REQUIRED_CALENDAR_SCOPES.every((scope) => have.has(scope));
}

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const FREEBUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT_MS = 8000;
const CALLBACK_PATH = "/settings/calendar/callback";

// ---------------------------------------------------------------------------
// Typed errors

export type GoogleErrorKind = "invalid_grant" | "not_found" | "unavailable" | "refused";

/** What a Google call can fail with. The message is the kind; it never carries a token, code or response text. */
export class GoogleCalendarError extends Error {
  constructor(
    readonly kind: GoogleErrorKind,
    /** Diagnostics from a 4xx answer: the HTTP status and Google's `error` as a safe enum. Never `error_description`. */
    readonly detail?: { status: number; oauth: GoogleOAuthError },
  ) {
    super(`Google Calendar call failed: ${kind}`);
    this.name = "GoogleCalendarError";
  }
}

/** Google's OAuth `error` values we log; anything else is "other" (E14 diagnostics). The text itself is never kept. */
export const GOOGLE_OAUTH_ERRORS = ["invalid_client", "invalid_grant", "redirect_uri_mismatch", "unauthorized_client", "invalid_request", "unsupported_grant_type", "access_denied", "other"] as const;
export type GoogleOAuthError = (typeof GOOGLE_OAUTH_ERRORS)[number];

function oauthErrorOf(value: unknown): GoogleOAuthError {
  return typeof value === "string" && (GOOGLE_OAUTH_ERRORS as readonly string[]).includes(value) ? (value as GoogleOAuthError) : "other";
}

/** Log fields for a failed Google call: `{ kind }`, plus `{ status, oauth }` when Google answered with a 4xx. */
export function googleErrorFields(caught: unknown): { kind: GoogleErrorKind | "unknown"; status?: number; oauth?: GoogleOAuthError } {
  const kind = googleErrorKind(caught);
  return caught instanceof GoogleCalendarError && caught.detail ? { kind, status: caught.detail.status, oauth: caught.detail.oauth } : { kind };
}

/** The kind of a failure, for a log line (`{ kind }`); anything unexpected is "unknown". */
export function googleErrorKind(caught: unknown): GoogleErrorKind | "unknown" {
  return caught instanceof GoogleCalendarError ? caught.kind : "unknown";
}

// ---------------------------------------------------------------------------
// Settings read from the Worker's secrets

export type GoogleConfig = { clientId: string; clientSecret: string; tokenKey: string };

/** The three secrets, or null when any is missing (E14-REQ-07: the tab shows "isn't set up" and nothing breaks). */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const tokenKey = process.env.GOOGLE_TOKEN_KEY?.trim();
  // The signed OAuth cookie needs FILE_LINK_SECRET too; without it Connect could only fail.
  const cookieSecret = process.env.FILE_LINK_SECRET ?? "";
  if (!clientId || !clientSecret || !tokenKey || !isKeyUsable(tokenKey) || cookieSecret.length < MIN_SECRET_LENGTH) return null;
  return { clientId, clientSecret, tokenKey };
}

export function isGoogleConfigured(): boolean {
  return googleConfig() !== null;
}

/** The staff address + `/settings/calendar/callback`, or null when the app's address is not a usable URL. */
export function redirectUri(appUrl: string | undefined = staffUrl()): string | null {
  const base = appUrl?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    const url = new URL(base + CALLBACK_PATH);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** True when the app is served over https (the OAuth cookie is then `Secure`). */
export function appUrlIsHttps(appUrl: string | undefined = staffUrl()): boolean {
  return appUrl?.trim().toLowerCase().startsWith("https://") ?? false;
}

// ---------------------------------------------------------------------------
// PKCE and the signed OAuth cookie (E14-REQ-02)

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** 32 random bytes as base64url: 43 characters, which RFC 7636 allows for a `code_verifier` and which also serves as `state`. */
export function randomUrlToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The S256 `code_challenge` for a verifier: base64url(SHA-256(verifier)). */
export async function codeChallengeFor(verifier: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));
}

export const OAUTH_COOKIE = "hd_gcal_oauth";
export const OAUTH_COOKIE_SECONDS = 600;
export const OAUTH_COOKIE_PATH = "/settings/calendar";
const COOKIE_PREFIX = "hiring-dashboard.gcal-oauth.v1:";
const MIN_SECRET_LENGTH = 32;

/** `self`: a staff member connecting their own calendar (story 15.1), not the church one. */
export type OAuthCookie = { state: string; verifier: string; userId: string; expiresAt: number; self?: boolean };

async function hmacKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** The cookie value: `base64url(JSON)` + "." + `base64url(HMAC-SHA256)`, signed under `FILE_LINK_SECRET` with its own message prefix so no other token can pass as it. */
export async function signOAuthCookie(
  payload: { state: string; verifier: string; userId: string; self?: boolean },
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<string> {
  const key = await hmacKey(secret);
  const body = toBase64Url(encoder.encode(JSON.stringify({ s: payload.state, v: payload.verifier, u: payload.userId, e: Math.floor(now.getTime() / 1000) + OAUTH_COOKIE_SECONDS, ...(payload.self ? { k: 1 } : {}) })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(COOKIE_PREFIX + body)));
  return `${body}.${toBase64Url(signature)}`;
}

/** The cookie's contents, or null when it is missing, badly signed, expired or malformed. Never throws. */
export async function verifyOAuthCookie(
  value: string | null | undefined,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<OAuthCookie | null> {
  try {
    if (!value) return null;
    const key = await hmacKey(secret);
    const parts = value.split(".");
    if (parts.length !== 2) return null;
    const signature = fromBase64Url(parts[1]);
    if (!signature) return null;
    const valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(COOKIE_PREFIX + parts[0]));
    if (!valid) return null;
    const raw = fromBase64Url(parts[0]);
    if (!raw) return null;
    const data = JSON.parse(new TextDecoder().decode(raw)) as { s?: unknown; v?: unknown; u?: unknown; e?: unknown; k?: unknown };
    if (typeof data.s !== "string" || typeof data.v !== "string" || typeof data.u !== "string" || typeof data.e !== "number") return null;
    if (data.e * 1000 <= now.getTime()) return null;
    return { state: data.s, verifier: data.v, userId: data.u, expiresAt: data.e, ...(data.k === 1 ? { self: true } : {}) };
  } catch {
    return null;
  }
}

/** The `Set-Cookie` value that sets the OAuth cookie, or (null) clears it. HttpOnly, SameSite=Lax, Secure over https, Path=/settings/calendar, 10 minutes. */
export function oauthCookieHeader(value: string | null, secure: boolean = appUrlIsHttps()): string {
  return `${OAUTH_COOKIE}=${value ?? ""}; Path=${OAUTH_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${value === null ? 0 : OAUTH_COOKIE_SECONDS}${secure ? "; Secure" : ""}`;
}

/** The OAuth cookie's value from a request's `Cookie` header, or null. */
export function oauthCookieFrom(cookieHeader: string | null): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === OAUTH_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/** True when two strings are equal, without stopping at the first difference. */
export function sameText(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** The `email` in the `id_token` Google's token endpoint returned. Read without checking the signature: it came straight from Google over TLS (Google's web-server guide allows this). */
export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  const payload = fromBase64Url(idToken.split(".")[1] ?? "");
  if (!payload) return null;
  try {
    const email = (JSON.parse(new TextDecoder().decode(payload)) as { email?: unknown }).email;
    return typeof email === "string" && email.trim().length > 0 && email.trim().length <= 254 ? email.trim() : null;
  } catch {
    return null;
  }
}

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

/** Turns an answer into a typed error, reading only the two fields that decide it. */
async function failureOf(response: Response): Promise<GoogleCalendarError> {
  let oauthError: unknown;
  let reason: unknown;
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string") oauthError = body.error;
    else if (body.error && typeof body.error === "object") {
      const first = (body.error as { errors?: { reason?: unknown }[] }).errors?.[0];
      reason = first?.reason;
    }
  } catch {
    // An answer that is not JSON still has its status.
  }
  const status = response.status;
  if ((status === 400 || status === 401) && oauthError === "invalid_grant") return new GoogleCalendarError("invalid_grant", { status, oauth: "invalid_grant" });
  if (status === 404 || status === 410) return new GoogleCalendarError("not_found");
  if (status === 429 || status >= 500) return new GoogleCalendarError("unavailable");
  if (status === 403 && (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")) return new GoogleCalendarError("unavailable");
  const detail = status >= 400 && status < 500 ? { status, oauth: oauthErrorOf(oauthError) } : undefined;
  return new GoogleCalendarError(status >= 400 && status < 500 && oauthError === "invalid_grant" ? "invalid_grant" : "refused", detail);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // A timeout, a dropped connection or DNS: all "Google didn't answer".
    throw new GoogleCalendarError("unavailable");
  }
}

function form(values: Record<string, string>): RequestInit {
  return { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(values).toString() };
}

function requireConfig(): GoogleConfig {
  const config = googleConfig();
  if (!config) throw new GoogleCalendarError("refused");
  return config;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    throw new GoogleCalendarError("unavailable");
  }
}

const realTransport: GoogleTransport = {
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect, self }) {
    const url = new URL(AUTHORIZE_URL);
    const params: Record<string, string> = {
      response_type: "code",
      client_id: requireConfig().clientId,
      redirect_uri: redirect,
      scope: self ? SELF_SCOPES : GOOGLE_SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      ...(self ? {} : { include_granted_scopes: "true" }),
    };
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  },

  async exchangeCode({ code, codeVerifier, redirectUri: redirect }) {
    const config = requireConfig();
    const response = await send(
      TOKEN_URL,
      form({ grant_type: "authorization_code", code, code_verifier: codeVerifier, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: redirect }),
    );
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    if (typeof body.access_token !== "string") throw new GoogleCalendarError("refused");
    return {
      accessToken: body.access_token,
      refreshToken: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined,
      scope: typeof body.scope === "string" ? body.scope : "",
      idToken: typeof body.id_token === "string" ? body.id_token : undefined,
    };
  },

  async refresh(refreshToken) {
    const config = requireConfig();
    const response = await send(TOKEN_URL, form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret }));
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    if (typeof body.access_token !== "string") throw new GoogleCalendarError("refused");
    return { accessToken: body.access_token, refreshToken: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined };
  },

  async freeBusy(accessToken, { timeMin, timeMax }) {
    const response = await send(FREEBUSY_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: [{ id: "primary" }] }),
    });
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    const primary = (body.calendars as Record<string, { busy?: unknown; errors?: { reason?: string }[] }> | undefined)?.primary;
    if (!primary) throw new GoogleCalendarError("not_found");
    if (primary.errors?.some((e) => e.reason === "notFound")) throw new GoogleCalendarError("not_found");
    if (primary.errors?.length) throw new GoogleCalendarError("refused");
    const busy = Array.isArray(primary.busy) ? primary.busy : [];
    return busy.flatMap((b) => {
      const block = b as { start?: unknown; end?: unknown };
      return typeof block.start === "string" && typeof block.end === "string" ? [{ start: block.start, end: block.end }] : [];
    });
  },

  async freeBusyCalendars(accessToken, { timeMin, timeMax }, ids) {
    const response = await send(FREEBUSY_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: ids.map((id) => ({ id })) }),
    });
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    const calendars = (body.calendars ?? {}) as Record<string, { busy?: unknown; errors?: unknown[] } | undefined>;
    return Object.fromEntries(
      ids.map((id) => {
        const found = calendars[id];
        // Missing, errored or unreadable in any part: unknown, never free.
        if (!found || found.errors?.length || !Array.isArray(found.busy)) return [id, null];
        const blocks = found.busy.map((b) => b as { start?: unknown; end?: unknown });
        if (!blocks.every((b) => typeof b.start === "string" && typeof b.end === "string")) return [id, null];
        return [id, blocks.map((b) => ({ start: b.start as string, end: b.end as string }))];
      }),
    );
  },

  async revoke(token) {
    const response = await send(REVOKE_URL, form({ token }));
    if (!response.ok) throw await failureOf(response);
  },

  async insertEvent(accessToken, event) {
    const url = new URL(EVENTS_URL);
    url.searchParams.set("conferenceDataVersion", "1");
    url.searchParams.set("sendUpdates", "all");
    const body: Record<string, unknown> = {
      id: event.id,
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone: "UTC" },
      end: { dateTime: event.end.toISOString(), timeZone: "UTC" },
      attendees: event.attendees.map((email) => ({ email })),
      guestsCanModify: false,
      // INV-8: the candidate must not see the staff interviewers' addresses.
      guestsCanSeeOtherGuests: false,
      ...(event.location ? { location: event.location } : {}),
      ...(event.meet ? { conferenceData: { createRequest: { requestId: event.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
    };
    const response = await send(url.toString(), {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    // 409: this id already exists (a retried insert whose answer was lost). The event is ours: read it.
    if (response.status === 409) return realTransport.getEvent(accessToken, event.id);
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async getEvent(accessToken, eventId) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("conferenceDataVersion", "1");
    const response = await send(url.toString(), { method: "GET", headers: { authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async patchEvent(accessToken, eventId, patch) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("conferenceDataVersion", "1");
    url.searchParams.set("sendUpdates", patch.sendUpdates);
    const body: Record<string, unknown> = {
      summary: patch.summary,
      description: patch.description,
      location: patch.location ?? null,
      start: { dateTime: patch.start.toISOString(), timeZone: "UTC" },
      end: { dateTime: patch.end.toISOString(), timeZone: "UTC" },
      attendees: patch.attendees.map((email) => ({ email })),
      ...(patch.meet === "add" ? { conferenceData: { createRequest: { requestId: patch.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
      ...(patch.meet === "remove" ? { conferenceData: null } : {}),
    };
    const response = await send(url.toString(), {
      method: "PATCH",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async deleteEvent(accessToken, eventId, sendUpdates) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("sendUpdates", sendUpdates);
    const response = await send(url.toString(), { method: "DELETE", headers: { authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw await failureOf(response);
  },
};

/** Reads only the fields the app uses from an event resource; anything unexpected is `refused`. */
function eventFrom(body: Record<string, unknown>): GoogleEvent {
  const when = (value: unknown): Date | null => {
    const text = (value as { dateTime?: unknown } | undefined)?.dateTime;
    if (typeof text !== "string") return null;
    const at = new Date(text);
    return Number.isNaN(at.getTime()) ? null : at;
  };
  const start = when(body.start);
  const end = when(body.end);
  const gone = body.status === "cancelled";
  if (typeof body.id !== "string" || (!gone && (!start || !end))) throw new GoogleCalendarError("refused");
  const conference = body.conferenceData as { createRequest?: { status?: { statusCode?: unknown } }; entryPoints?: { entryPointType?: unknown; uri?: unknown }[] } | undefined;
  const code = conference?.createRequest?.status?.statusCode;
  const video = conference?.entryPoints?.find((e) => e.entryPointType === "video" && typeof e.uri === "string")?.uri;
  const link = typeof video === "string" ? video : typeof body.hangoutLink === "string" ? body.hangoutLink : null;
  const meetUrl = link && link.startsWith("https://meet.google.com/") ? link : null;
  return {
    id: body.id,
    iCalUid: typeof body.iCalUID === "string" ? body.iCalUID : `${body.id}@google.com`,
    sequence: typeof body.sequence === "number" ? body.sequence : 0,
    status: body.status === "cancelled" ? "cancelled" : body.status === "tentative" ? "tentative" : "confirmed",
    // A cancelled event can come back without times (story 14.3); they are not used then.
    start: start ?? new Date(0),
    end: end ?? new Date(0),
    meetUrl,
    meetStatus: meetUrl ? "success" : code === "pending" ? "pending" : code === "failure" ? "failure" : conference ? "pending" : null,
  };
}

// ---------------------------------------------------------------------------
// The fake (tests and end-to-end): state in a file, so the server and the test share it

export const FAKE_CODE = "fake-code";
export const FAKE_ACCESS_TOKEN = "fake-access-token-3f9a1c";
export const FAKE_REFRESH_TOKEN = "fake-refresh-token-7b2e4d";
export const FAKE_ROTATED_REFRESH_TOKEN = "fake-refresh-token-rotated-91c5aa";
export const FAKE_EMAIL = "calendar.fake@example.org";
export const FAKE_SELF_CODE = "fake-code-self";
const FAKE_SELF_REFRESH = "fake-refresh-token-self:";
const FAKE_SELF_ACCESS = "fake-access-token-self:";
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

async function fakeIdToken(email: string): Promise<string> {
  const part = (value: unknown) => toBase64Url(encoder.encode(JSON.stringify(value)));
  return `${part({ alg: "none" })}.${part({ email, email_verified: true })}.fake-signature`;
}

/** Reads the state, lets `step` answer or throw, and always saves the call it recorded. */
async function withFake<T>(call: FakeCall, step: (state: FakeState) => T | Promise<T>): Promise<T> {
  const state = await readFakeState();
  state.calls.push({ ...call, body: redact(call.body) });
  try {
    return await step(state);
  } finally {
    await writeFakeState(state);
  }
}

const fakeTransport: GoogleTransport = {
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect, self }) {
    return withFake({ method: "GET", path: "/authorize", query: { code_challenge: codeChallenge, code_challenge_method: "S256", scope: self ? SELF_SCOPES : GOOGLE_SCOPES }, body: null }, () => {
      const url = new URL(redirect);
      url.searchParams.set("code", self ? FAKE_SELF_CODE : FAKE_CODE);
      url.searchParams.set("state", state);
      return url.toString();
    });
  },

  async exchangeCode({ code, codeVerifier }) {
    return withFake({ method: "POST", path: "/token", query: {}, body: { grant_type: "authorization_code", code, code_verifier: codeVerifier } }, async (state) => {
      if (code === FAKE_SELF_CODE) {
        return { accessToken: FAKE_SELF_ACCESS + state.email.toLowerCase(), refreshToken: FAKE_SELF_REFRESH + state.email.toLowerCase(), scope: SELF_SCOPES, idToken: await fakeIdToken(state.email) };
      }
      if (code !== FAKE_CODE) throw new GoogleCalendarError("invalid_grant");
      return {
        accessToken: FAKE_ACCESS_TOKEN,
        refreshToken: state.omitRefreshToken ? undefined : FAKE_REFRESH_TOKEN,
        scope: state.scope,
        idToken: await fakeIdToken(state.email),
      };
    });
  },

  async refresh(refreshToken) {
    return withFake({ method: "POST", path: "/token", query: {}, body: { grant_type: "refresh_token", refresh_token: refreshToken } }, (state) => {
      if (refreshToken.startsWith(FAKE_SELF_REFRESH)) {
        const email = refreshToken.slice(FAKE_SELF_REFRESH.length);
        if (state.calendars[email]?.revoked) throw new GoogleCalendarError("invalid_grant");
        return { accessToken: FAKE_SELF_ACCESS + email, refreshToken: undefined };
      }
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      return { accessToken: FAKE_ACCESS_TOKEN, refreshToken: state.rotateRefreshToken ? FAKE_ROTATED_REFRESH_TOKEN : undefined };
    });
  },

  async freeBusy(accessToken, { timeMin, timeMax }) {
    return withFake({ method: "POST", path: "/calendar/v3/freeBusy", query: {}, body: { timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: [{ id: "primary" }] } }, (state) => {
      if (accessToken.startsWith(FAKE_SELF_ACCESS)) return state.calendars[accessToken.slice(FAKE_SELF_ACCESS.length)]?.busy ?? [];
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (state.freeBusyFailures > 0) {
        state.freeBusyFailures -= 1;
        throw new GoogleCalendarError("unavailable");
      }
      return state.busy;
    });
  },

  async freeBusyCalendars(_accessToken, { timeMin, timeMax }, ids) {
    return withFake({ method: "POST", path: "/calendar/v3/freeBusy", query: {}, body: { timeMin, timeMax, items: ids.map((id) => ({ id })) } }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      return Object.fromEntries(
        ids.map((id) => {
          const found = state.calendars[id.toLowerCase()];
          return [id, found?.unreadable ? null : (found?.busy ?? [])];
        }),
      );
    });
  },

  async revoke(token) {
    return withFake({ method: "POST", path: "/revoke", query: {}, body: { token } }, (state) => {
      if (state.revokeStatus >= 500) throw new GoogleCalendarError("unavailable");
      if (state.revokeStatus >= 400) throw new GoogleCalendarError("refused");
      if (!token.startsWith(FAKE_SELF_REFRESH)) state.revoked = true;
    });
  },

  async insertEvent(_accessToken, event) {
    const body = {
      id: event.id,
      summary: event.summary,
      description: event.description,
      location: event.location ?? null,
      start: event.start.toISOString(),
      end: event.end.toISOString(),
      attendees: event.attendees.map((email) => ({ email })),
      conferenceData: event.meet ? { createRequest: { requestId: event.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } : null,
    };
    return withFake({ method: "POST", path: "/calendar/v3/calendars/primary/events", query: { conferenceDataVersion: "1", sendUpdates: "all" }, body }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (fakeShouldFail(event.attendees)) throw new GoogleCalendarError("unavailable");
      const existing = state.events[event.id];
      const record: FakeEvent = existing ?? {
        id: event.id,
        iCalUid: `${event.id}@google.com`,
        sequence: 0,
        status: "confirmed",
        start: event.start.toISOString(),
        end: event.end.toISOString(),
        meet: event.meet,
        meetUrl: event.meet ? `https://meet.google.com/${event.id.slice(0, 3)}-${event.id.slice(3, 7)}-${event.id.slice(7, 10)}` : null,
        attendees: event.attendees,
      };
      state.events[event.id] = record;
      return fakeEventResult(state, record);
    });
  },

  async getEvent(_accessToken, eventId) {
    return withFake({ method: "GET", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { conferenceDataVersion: "1" }, body: null }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      const record = state.events[eventId];
      if (!record) throw new GoogleCalendarError("not_found");
      return fakeEventResult(state, record);
    });
  },

  async patchEvent(_accessToken, eventId, patch) {
    const body = {
      summary: patch.summary,
      description: patch.description,
      location: patch.location,
      start: patch.start.toISOString(),
      end: patch.end.toISOString(),
      attendees: patch.attendees.map((email) => ({ email })),
      conferenceData: patch.meet === "add" ? { createRequest: { requestId: patch.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } : patch.meet === "remove" ? null : undefined,
    };
    return withFake(
      { method: "PATCH", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { conferenceDataVersion: "1", sendUpdates: patch.sendUpdates }, body },
      (state) => {
        if (state.revoked) throw new GoogleCalendarError("invalid_grant");
        if (fakeShouldFail(patch.attendees)) throw new GoogleCalendarError("unavailable");
        const record = state.events[eventId];
        if (!record) throw new GoogleCalendarError("not_found");
        record.start = patch.start.toISOString();
        record.end = patch.end.toISOString();
        record.attendees = patch.attendees;
        record.sequence += 1;
        if (patch.meet === "add") {
          record.meet = true;
          record.meetUrl = `https://meet.google.com/${eventId.slice(0, 3)}-${eventId.slice(3, 7)}-${eventId.slice(7, 10)}`;
        } else if (patch.meet === "remove") {
          record.meet = false;
          record.meetUrl = null;
        }
        return fakeEventResult(state, record);
      },
    );
  },

  async deleteEvent(_accessToken, eventId, sendUpdates) {
    return withFake({ method: "DELETE", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { sendUpdates }, body: null }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (!state.events[eventId]) throw new GoogleCalendarError("not_found");
      delete state.events[eventId];
    });
  },
};

/** The answer for an event read: a Meet link is `pending` for the configured number of reads, then ready. */
function fakeEventResult(state: FakeState, record: FakeEvent): GoogleEvent {
  let meetStatus: MeetStatus | null = null;
  let meetUrl: string | null = null;
  if (record.meet) {
    if (state.meetNeverReady || state.meetPendingReads > 0) {
      if (!state.meetNeverReady) state.meetPendingReads -= 1;
      meetStatus = "pending";
    } else {
      meetStatus = "success";
      meetUrl = record.meetUrl;
    }
  }
  return {
    id: record.id,
    iCalUid: record.iCalUid,
    sequence: record.sequence,
    status: record.status,
    start: new Date(record.start),
    end: new Date(record.end),
    meetUrl,
    meetStatus,
  };
}

// ---------------------------------------------------------------------------
// The client: retries and the connection

let testTransport: GoogleTransport | null = null;

/** Tests swap the transport (a fake object); null puts the real one back. */
export function setGoogleCalendarServiceForTests(fake: GoogleTransport | null): void {
  testTransport = fake;
}

function transport(): GoogleTransport {
  if (testTransport) return testTransport;
  return process.env.GOOGLE_CALENDAR_TRANSPORT === "fake" ? fakeTransport : realTransport;
}

let retryDelays: number[] = [500, 1000];

/** Tests shorten the waits between retries. */
export function setRetryDelaysForTests(delays: number[] | null): void {
  retryDelays = delays ?? [500, 1000];
}

/** E14: a 429, a 5xx or a rate-limit 403 (all `unavailable`) is tried twice more, after 0.5 and 1 second. */
async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (caught) {
      if (!(caught instanceof GoogleCalendarError) || caught.kind !== "unavailable" || attempt >= retryDelays.length) throw caught;
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}

/** The URL to send the browser to, with the ten parameters of E14-REQ-02. */
export function authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string; self?: boolean }): Promise<string> {
  return transport().authorizeUrl(params);
}

export type Authorization = { refreshToken: string | null; accessToken: string; scope: string; email: string | null };

/** E14-REQ-03: the code for tokens. The caller stores only the refresh token, and never logs any of it. */
export async function exchangeAuthorizationCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<Authorization> {
  const grant = await withRetry(() => transport().exchangeCode(params));
  return { refreshToken: grant.refreshToken ?? null, accessToken: grant.accessToken, scope: grant.scope, email: emailFromIdToken(grant.idToken) };
}

/** E14-REQ-05: revokes a token at Google (the refresh token on Disconnect). */
export async function revoke(token: string): Promise<void> {
  await withRetry(() => transport().revoke(token));
}

/** The additional data a connection's sealed token is bound to. */
export function connectionAad(connectionId: string): string {
  return `calendar_connection:${connectionId}`;
}

/** E14-REQ-04: `invalid_grant` keeps the row and sets Reconnect needed, once, with one audit event (ids only). */
async function markReconnectNeeded(connectionId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(calendarConnection)
      .set({ status: "reconnect_needed", reconnectNeededAt: new Date(), updatedAt: new Date() })
      .where(and(eq(calendarConnection.id, connectionId), eq(calendarConnection.status, "connected")))
      .returning({ id: calendarConnection.id });
    if (updated.length === 0) return;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "calendar.reconnect_needed",
      outcome: "allowed",
      recordType: "calendar_connection",
      recordId: connectionId,
      details: { actor: "system" },
    });
  });
}

/**
 * A fresh access token for the connected calendar, fetched for this use and not
 * stored (E14, D14-4). `invalid_grant` (a revoked or unreadable refresh token)
 * sets Reconnect needed and is thrown. A new refresh token in the answer is
 * sealed and saved under a row lock (G4).
 */
export async function accessToken(): Promise<string> {
  const config = requireConfig();
  const db = getDb();
  const [row] = await db.select().from(calendarConnection).limit(1);
  if (!row) throw new GoogleCalendarError("not_found");
  if (row.status !== "connected") throw new GoogleCalendarError("invalid_grant");
  const refreshToken = await open(row.refreshTokenSealed, config.tokenKey, connectionAad(row.id));
  if (!refreshToken) {
    await markReconnectNeeded(row.id);
    throw new GoogleCalendarError("invalid_grant");
  }
  let answer: { accessToken: string; refreshToken?: string };
  try {
    answer = await withRetry(() => transport().refresh(refreshToken));
  } catch (caught) {
    if (caught instanceof GoogleCalendarError && caught.kind === "invalid_grant") await markReconnectNeeded(row.id);
    throw caught;
  }
  if (answer.refreshToken && answer.refreshToken !== refreshToken) {
    const sealed = await seal(answer.refreshToken, config.tokenKey, connectionAad(row.id));
    await db.transaction(async (tx) => {
      const [locked] = await tx.select({ id: calendarConnection.id }).from(calendarConnection).where(eq(calendarConnection.id, row.id)).for("update");
      if (!locked) return;
      await tx.update(calendarConnection).set({ refreshTokenSealed: sealed, updatedAt: new Date() }).where(eq(calendarConnection.id, row.id));
    });
  }
  return answer.accessToken;
}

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

/** The connected calendar's busy blocks between two moments (E14-REQ-02). Story 14.2 reads them to suggest times. */
export async function freeBusy(timeMin: Date, timeMax: Date): Promise<BusyBlock[]> {
  const token = await accessToken();
  const blocks = await withRetry(() => transport().freeBusy(token, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() }));
  return blocks.flatMap((b) => {
    const start = new Date(b.start);
    const end = new Date(b.end);
    return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ? [] : [{ start, end }];
  });
}

// ---------------------------------------------------------------------------
// Story 15.1: colleagues' free/busy

function toBlocks(blocks: { start: string; end: string }[]): BusyBlock[] | null {
  const parsed = blocks.map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
  return parsed.some((b) => Number.isNaN(b.start.getTime()) || Number.isNaN(b.end.getTime())) ? null : parsed;
}

/** Google's limit on calendars in one free/busy request. */
const FREEBUSY_MAX_CALENDARS = 50;

/** Colleagues' busy blocks by address, read with the church connection. Null: Google won't show that calendar. */
export async function teamFreeBusy(timeMin: Date, timeMax: Date, emails: string[]): Promise<Map<string, BusyBlock[] | null>> {
  const result = new Map<string, BusyBlock[] | null>();
  if (emails.length === 0) return result;
  const token = await accessToken();
  const range = { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() };
  for (let i = 0; i < emails.length; i += FREEBUSY_MAX_CALENDARS) {
    const ids = emails.slice(i, i + FREEBUSY_MAX_CALENDARS);
    const answer = await withRetry(() => transport().freeBusyCalendars(token, range, ids));
    for (const id of ids) {
      const blocks = answer[id];
      result.set(id, blocks ? toBlocks(blocks) : null);
    }
  }
  return result;
}

/** The additional data a staff member's sealed token is bound to. */
export function staffConnectionAad(userId: string): string {
  return `staff_calendar_connection:${userId}`;
}

/** A staff member's own busy blocks, read with their own connection. `invalid_grant` marks it Reconnect needed. */
export async function ownFreeBusy(userId: string, timeMin: Date, timeMax: Date): Promise<BusyBlock[]> {
  const config = requireConfig();
  const db = getDb();
  const [row] = await db.select().from(staffCalendarConnection).where(eq(staffCalendarConnection.userId, userId));
  if (!row) throw new GoogleCalendarError("not_found");
  if (row.status !== "connected") throw new GoogleCalendarError("invalid_grant");
  try {
    const refreshToken = await open(row.refreshTokenSealed, config.tokenKey, staffConnectionAad(userId));
    if (!refreshToken) throw new GoogleCalendarError("invalid_grant");
    const answer = await withRetry(() => transport().refresh(refreshToken));
    if (answer.refreshToken && answer.refreshToken !== refreshToken) {
      const sealed = await seal(answer.refreshToken, config.tokenKey, staffConnectionAad(userId));
      await db.update(staffCalendarConnection).set({ refreshTokenSealed: sealed }).where(eq(staffCalendarConnection.userId, userId));
    }
    const blocks = await withRetry(() => transport().freeBusy(answer.accessToken, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() }));
    const parsed = toBlocks(blocks);
    if (!parsed) throw new GoogleCalendarError("refused");
    return parsed;
  } catch (caught) {
    if (caught instanceof GoogleCalendarError && caught.kind === "invalid_grant") {
      await db.update(staffCalendarConnection).set({ status: "reconnect_needed" }).where(eq(staffCalendarConnection.userId, userId));
    }
    throw caught;
  }
}
