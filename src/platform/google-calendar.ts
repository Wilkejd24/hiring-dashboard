import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/src/core/audit";
import { CHURCH_TIME_ZONE } from "@/src/core/church-date";
import { calendarConnection } from "@/src/hiring/schema";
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

/** True when the space-separated `granted` scopes (as Google returned them) hold both calendar scopes. */
export function hasRequiredScopes(granted: string): boolean {
  const have = new Set(granted.split(/\s+/).filter(Boolean));
  return REQUIRED_CALENDAR_SCOPES.every((scope) => have.has(scope));
}

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const FREEBUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy";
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

/** `BETTER_AUTH_URL` + `/settings/calendar/callback`, or null when the app's address is not a usable URL. */
export function redirectUri(appUrl: string | undefined = process.env.BETTER_AUTH_URL): string | null {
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
export function appUrlIsHttps(appUrl: string | undefined = process.env.BETTER_AUTH_URL): boolean {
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

export type OAuthCookie = { state: string; verifier: string; userId: string; expiresAt: number };

async function hmacKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** The cookie value: `base64url(JSON)` + "." + `base64url(HMAC-SHA256)`, signed under `FILE_LINK_SECRET` with its own message prefix so no other token can pass as it. */
export async function signOAuthCookie(
  payload: { state: string; verifier: string; userId: string },
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<string> {
  const key = await hmacKey(secret);
  const body = toBase64Url(encoder.encode(JSON.stringify({ s: payload.state, v: payload.verifier, u: payload.userId, e: Math.floor(now.getTime() / 1000) + OAUTH_COOKIE_SECONDS })));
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
    const data = JSON.parse(new TextDecoder().decode(raw)) as { s?: unknown; v?: unknown; u?: unknown; e?: unknown };
    if (typeof data.s !== "string" || typeof data.v !== "string" || typeof data.u !== "string" || typeof data.e !== "number") return null;
    if (data.e * 1000 <= now.getTime()) return null;
    return { state: data.s, verifier: data.v, userId: data.u, expiresAt: data.e };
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

export interface GoogleTransport {
  authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string }): Promise<string>;
  exchangeCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<TokenGrant>;
  refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken?: string }>;
  freeBusy(accessToken: string, range: { timeMin: string; timeMax: string }): Promise<{ start: string; end: string }[]>;
  revoke(token: string): Promise<void>;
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
  if (status === 404) return new GoogleCalendarError("not_found");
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
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect }) {
    const url = new URL(AUTHORIZE_URL);
    const params: Record<string, string> = {
      response_type: "code",
      client_id: requireConfig().clientId,
      redirect_uri: redirect,
      scope: GOOGLE_SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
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

  async revoke(token) {
    const response = await send(REVOKE_URL, form({ token }));
    if (!response.ok) throw await failureOf(response);
  },
};

// ---------------------------------------------------------------------------
// The fake (tests and end-to-end): state in a file, so the server and the test share it

export const FAKE_CODE = "fake-code";
export const FAKE_ACCESS_TOKEN = "fake-access-token-3f9a1c";
export const FAKE_REFRESH_TOKEN = "fake-refresh-token-7b2e4d";
export const FAKE_ROTATED_REFRESH_TOKEN = "fake-refresh-token-rotated-91c5aa";
export const FAKE_EMAIL = "calendar.fake@example.org";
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
  calls: FakeCall[];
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
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect }) {
    return withFake({ method: "GET", path: "/authorize", query: { code_challenge: codeChallenge, code_challenge_method: "S256", scope: GOOGLE_SCOPES }, body: null }, () => {
      const url = new URL(redirect);
      url.searchParams.set("code", FAKE_CODE);
      url.searchParams.set("state", state);
      return url.toString();
    });
  },

  async exchangeCode({ code, codeVerifier }) {
    return withFake({ method: "POST", path: "/token", query: {}, body: { grant_type: "authorization_code", code, code_verifier: codeVerifier } }, async (state) => {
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
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      return { accessToken: FAKE_ACCESS_TOKEN, refreshToken: state.rotateRefreshToken ? FAKE_ROTATED_REFRESH_TOKEN : undefined };
    });
  },

  async freeBusy(_accessToken, { timeMin, timeMax }) {
    return withFake({ method: "POST", path: "/calendar/v3/freeBusy", query: {}, body: { timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: [{ id: "primary" }] } }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (state.freeBusyFailures > 0) {
        state.freeBusyFailures -= 1;
        throw new GoogleCalendarError("unavailable");
      }
      return state.busy;
    });
  },

  async revoke(token) {
    return withFake({ method: "POST", path: "/revoke", query: {}, body: { token } }, (state) => {
      if (state.revokeStatus >= 500) throw new GoogleCalendarError("unavailable");
      if (state.revokeStatus >= 400) throw new GoogleCalendarError("refused");
      state.revoked = true;
    });
  },
};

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
export function authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string }): Promise<string> {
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
