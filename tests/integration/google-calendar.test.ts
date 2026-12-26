import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import {
  FAKE_ACCESS_TOKEN,
  FAKE_CODE,
  FAKE_REFRESH_TOKEN,
  FAKE_ROTATED_REFRESH_TOKEN,
  readFakeState,
  writeFakeState,
  freshFakeState,
} from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES, hasRequiredScopes } from "@/data/platform/google-calendar/scopes";
import { GoogleCalendarError, googleErrorFields, type GoogleOAuthError } from "@/data/platform/google-calendar/errors";
import { accessToken, connectionAad } from "@/data/platform/google-calendar/church-connection";
import {
  authorizeUrl,
  exchangeAuthorizationCode,
  revoke,
} from "@/data/platform/google-calendar/authorization";
import {
  codeChallengeFor,
  emailFromIdToken,
  oauthCookieFrom,
  oauthCookieHeader,
  randomUrlToken,
  signOAuthCookie,
  verifyOAuthCookie,
} from "@/data/platform/google-calendar/oauth-handshake";
import { freeBusy } from "@/data/platform/google-calendar/free-busy";
import { redirectUri } from "@/data/platform/google-calendar/settings";
import { setGoogleCalendarServiceForTests, setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { type GoogleTransport } from "@/data/platform/google-calendar/transport";
import { open, seal } from "@/data/platform/secret-box";
import { addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

const KEY = Buffer.alloc(32, 5).toString("base64");
const ENV = { GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret", GOOGLE_TOKEN_KEY: KEY };
let dir: string;
const saved: Record<string, string | undefined> = {};

beforeEach(async () => {
  await resetDatabase();
  await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
  dir = mkdtempSync(join(tmpdir(), "gcal-"));
  for (const name of [...Object.keys(ENV), "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE"]) saved[name] = process.env[name];
  Object.assign(process.env, ENV, { GOOGLE_CALENDAR_TRANSPORT: "fake", GOOGLE_FAKE_FILE: join(dir, "fake.json") });
  setRetryDelaysForTests([0, 0]);
});

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  setGoogleCalendarServiceForTests(null);
  setRetryDelaysForTests(null);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

async function connectRow(token = FAKE_REFRESH_TOKEN) {
  const hm = await addUser({ email: "hm@example.org", appRole: "hiring_manager" });
  const id = "0193a000-0000-7000-8000-0000000000aa";
  await getDb().insert(calendarConnection).values({
    id,
    provider: "google",
    googleEmail: "church@example.org",
    scopes: GOOGLE_SCOPES,
    refreshTokenSealed: await seal(token, KEY, connectionAad(id)),
    status: "connected",
    connectedBy: hm.id,
    connectedAt: new Date(),
  });
  return id;
}

const rowOf = async () => (await getDb().select().from(calendarConnection))[0];

describe("authorize URL, PKCE and the signed cookie (E14-REQ-02)", () => {
  it("carries the ten parameters, the scope constant, and a challenge that is base64url(SHA-256(verifier))", async () => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    const verifier = randomUrlToken();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const challenge = await codeChallengeFor(verifier);
    const url = new URL(await authorizeUrl({ state: "st", codeChallenge: challenge, redirectUri: "https://app.example.org/settings/calendar/callback" }));
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "test-client-id",
      redirect_uri: "https://app.example.org/settings/calendar/callback",
      scope: "openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned",
      state: "st",
      code_challenge: challenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    });
    // RFC 7636 appendix B's example pair.
    expect(await codeChallengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("builds the redirect URI from BETTER_AUTH_URL and says nothing for an unusable one", () => {
    expect(redirectUri("https://app.example.org/")).toBe("https://app.example.org/settings/calendar/callback");
    expect(redirectUri("")).toBeNull();
    expect(redirectUri("   ")).toBeNull();
    expect(redirectUri("not a url")).toBeNull();
  });

  it("signs a cookie that verifies for 10 minutes and not after, and not with another secret or one changed byte", async () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const value = await signOAuthCookie({ state: "s", verifier: "v", userId: "u" }, now);
    expect(await verifyOAuthCookie(value, now)).toMatchObject({ state: "s", verifier: "v", userId: "u" });
    expect(await verifyOAuthCookie(value, new Date(now.getTime() + 599_000))).not.toBeNull();
    expect(await verifyOAuthCookie(value, new Date(now.getTime() + 601_000))).toBeNull();
    expect(await verifyOAuthCookie(value, now, "another-secret-another-secret-another-secret")).toBeNull();
    expect(await verifyOAuthCookie(value.slice(0, -10) + (value.at(-10) === "A" ? "B" : "A") + value.slice(-9), now)).toBeNull();
    expect(await verifyOAuthCookie(null, now)).toBeNull();
    expect(await verifyOAuthCookie("garbage", now)).toBeNull();
  });

  it("sets the cookie HttpOnly, SameSite=Lax, Path=/settings/calendar, 600 seconds, Secure over https", () => {
    expect(oauthCookieHeader("abc", true)).toBe("hd_gcal_oauth=abc; Path=/settings/calendar; HttpOnly; SameSite=Lax; Max-Age=600; Secure");
    expect(oauthCookieHeader("abc", false)).not.toContain("Secure");
    expect(oauthCookieHeader(null, false)).toContain("Max-Age=0");
    expect(oauthCookieFrom("a=1; hd_gcal_oauth=xyz.abc; b=2")).toBe("xyz.abc");
    expect(oauthCookieFrom(null)).toBeNull();
  });

  it("reads the email from an id_token and the two calendar scopes from a grant", () => {
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    expect(emailFromIdToken(`${part({})}.${part({ email: "a@example.org" })}.x`)).toBe("a@example.org");
    expect(emailFromIdToken(`${part({})}.${part({})}.x`)).toBeNull();
    expect(emailFromIdToken("nonsense")).toBeNull();
    expect(emailFromIdToken(undefined)).toBeNull();
    expect(hasRequiredScopes(GOOGLE_SCOPES)).toBe(true);
    expect(hasRequiredScopes("openid email")).toBe(false);
    expect(hasRequiredScopes("openid email https://www.googleapis.com/auth/calendar.freebusy")).toBe(false);
  });
});

describe("the fake transport (GOOGLE_CALENDAR_TRANSPORT=fake)", () => {
  it("answers with the app's own callback, code=fake-code and the same state, and keeps the PKCE pair", async () => {
    const verifier = randomUrlToken();
    const challenge = await codeChallengeFor(verifier);
    const url = new URL(await authorizeUrl({ state: "st-1", codeChallenge: challenge, redirectUri: "http://localhost:3000/settings/calendar/callback" }));
    expect(`${url.origin}${url.pathname}`).toBe("http://localhost:3000/settings/calendar/callback");
    expect(url.searchParams.get("code")).toBe(FAKE_CODE);
    expect(url.searchParams.get("state")).toBe("st-1");

    const grant = await exchangeAuthorizationCode({ code: FAKE_CODE, codeVerifier: verifier, redirectUri: "http://localhost:3000/settings/calendar/callback" });
    expect(grant).toMatchObject({ refreshToken: FAKE_REFRESH_TOKEN, scope: GOOGLE_SCOPES, email: "calendar.fake@example.org" });

    const calls = (await readFakeState()).calls;
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /authorize", "POST /token"]);
    // The verifier sent at the exchange matches the challenge sent at connect.
    expect(await codeChallengeFor(String(calls[1].body?.code_verifier))).toBe(calls[0].query.code_challenge);
    // Tokens and codes are never in the fake's record.
    expect(JSON.stringify(calls)).not.toContain(FAKE_CODE);
    expect(calls[1].body?.code).toBe("[token]");
  });

  it("answers invalid_grant to a wrong code and to a revoked token, and 'no refresh token' when told to", async () => {
    await expect(exchangeAuthorizationCode({ code: "other", codeVerifier: "v", redirectUri: "x" })).rejects.toMatchObject({ kind: "invalid_grant" });
    await writeFakeState({ ...freshFakeState(), omitRefreshToken: true });
    expect((await exchangeAuthorizationCode({ code: FAKE_CODE, codeVerifier: "v", redirectUri: "x" })).refreshToken).toBeNull();
  });
});

describe("free/busy and the connection (E14-REQ-02, 04)", () => {
  it("returns the busy blocks and logs the call with the token replaced", async () => {
    await connectRow();
    await writeFakeState({ ...freshFakeState(), busy: [{ start: "2026-12-17T15:00:00Z", end: "2026-12-17T16:00:00Z" }] });
    const blocks = await freeBusy(new Date("2026-12-17T00:00:00Z"), new Date("2026-12-18T00:00:00Z"));
    expect(blocks).toEqual([{ start: new Date("2026-12-17T15:00:00Z"), end: new Date("2026-12-17T16:00:00Z") }]);
    const calls = (await readFakeState()).calls;
    expect(calls.map((c) => c.path)).toEqual(["/token", "/calendar/v3/freeBusy"]);
    expect(calls[0].body).toEqual({ grant_type: "refresh_token", refresh_token: "[token]" });
    expect(calls[1].body).toEqual({ timeMin: "2026-12-17T00:00:00.000Z", timeMax: "2026-12-18T00:00:00.000Z", timeZone: "America/Chicago", items: [{ id: "primary" }] });
    expect(JSON.stringify(calls)).not.toContain(FAKE_REFRESH_TOKEN);
  });

  it("retries a 503 twice and returns the third answer: three free/busy calls", async () => {
    await connectRow();
    await writeFakeState({ ...freshFakeState(), freeBusyFailures: 2 });
    await expect(freeBusy(new Date(), new Date())).resolves.toEqual([]);
    expect((await readFakeState()).calls.filter((c) => c.path === "/calendar/v3/freeBusy")).toHaveLength(3);
  });

  it("gives up after two retries with 'unavailable', holding no token", async () => {
    await connectRow();
    await writeFakeState({ ...freshFakeState(), freeBusyFailures: 5 });
    const failure = await freeBusy(new Date(), new Date()).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(GoogleCalendarError);
    expect(failure).toMatchObject({ kind: "unavailable" });
    expect(String((failure as Error).message)).not.toContain(FAKE_REFRESH_TOKEN);
    expect((await readFakeState()).calls.filter((c) => c.path === "/calendar/v3/freeBusy")).toHaveLength(3);
    expect((await rowOf()).status).toBe("connected");
  });

  it("invalid_grant sets Reconnect needed once, keeps the row, and audits calendar.reconnect_needed with the id only", async () => {
    const id = await connectRow();
    await writeFakeState({ ...freshFakeState(), revoked: true });
    await expect(freeBusy(new Date(), new Date())).rejects.toMatchObject({ kind: "invalid_grant" });
    const row = await rowOf();
    expect(row.status).toBe("reconnect_needed");
    expect(row.reconnectNeededAt).toBeInstanceOf(Date);

    // The next call does not go to Google at all.
    const before = (await readFakeState()).calls.length;
    await expect(freeBusy(new Date(), new Date())).rejects.toMatchObject({ kind: "invalid_grant" });
    expect((await readFakeState()).calls).toHaveLength(before);

    const events = (await auditEvents()).filter((e) => e.action === "calendar.reconnect_needed");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ recordType: "calendar_connection", recordId: id, actorUserId: null, details: { actor: "system" } });
  });

  it("a refresh token Google no longer accepts under our key (wrong key) also sets Reconnect needed", async () => {
    await connectRow();
    process.env.GOOGLE_TOKEN_KEY = Buffer.alloc(32, 6).toString("base64");
    await expect(accessToken()).rejects.toMatchObject({ kind: "invalid_grant" });
    expect((await rowOf()).status).toBe("reconnect_needed");
  });

  it("saves a new refresh token Google sends, sealed, and an ordinary refresh changes nothing", async () => {
    const id = await connectRow();
    const before = Buffer.from((await rowOf()).refreshTokenSealed);
    expect(await accessToken()).toBe(FAKE_ACCESS_TOKEN);
    expect(Buffer.from((await rowOf()).refreshTokenSealed).equals(before)).toBe(true);

    await writeFakeState({ ...freshFakeState(), rotateRefreshToken: true });
    expect(await accessToken()).toBe(FAKE_ACCESS_TOKEN);
    const after = (await rowOf()).refreshTokenSealed;
    expect(Buffer.from(after).toString("latin1")).not.toContain("rotated");
    expect(await open(after, KEY, connectionAad(id))).toBe(FAKE_ROTATED_REFRESH_TOKEN);
  });

  it("with no connection: not_found; without the secrets: refused (nothing is called)", async () => {
    await expect(accessToken()).rejects.toMatchObject({ kind: "not_found" });
    delete process.env.GOOGLE_CLIENT_ID;
    await expect(accessToken()).rejects.toMatchObject({ kind: "refused" });
  });

  it("revoke posts the token (replaced in the record) and a failing revoke is a typed error", async () => {
    await revoke(FAKE_REFRESH_TOKEN);
    expect((await readFakeState()).calls.at(-1)).toMatchObject({ method: "POST", path: "/revoke", body: { token: "[token]" } });
    await writeFakeState({ ...freshFakeState(), revokeStatus: 500 });
    await expect(revoke(FAKE_REFRESH_TOKEN)).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("setGoogleCalendarServiceForTests swaps the transport", async () => {
    await connectRow();
    const fake: GoogleTransport = {
      authorizeUrl: async () => "x",
      exchangeCode: async () => ({ accessToken: "a", scope: "" }),
      refresh: async () => ({ accessToken: "swapped" }),
      freeBusy: async () => [{ start: "2026-12-17T15:00:00Z", end: "2026-12-17T16:00:00Z" }],
      freeBusyCalendars: async () => ({}),
      revoke: async () => {},
      insertEvent: async () => {
        throw new Error("not used");
      },
      getEvent: async () => {
        throw new Error("not used");
      },
      patchEvent: async () => {
        throw new Error("not used");
      },
      deleteEvent: async () => {},
    };
    setGoogleCalendarServiceForTests(fake);
    expect(await accessToken()).toBe("swapped");
    expect(await freeBusy(new Date(), new Date())).toHaveLength(1);
  });
});

describe("the real transport (fetch mocked; Google is never called)", () => {
  beforeEach(() => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
  });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("exchanges a code with the six form fields and never returns the response body in an error", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ access_token: "a1", refresh_token: "r1", scope: GOOGLE_SCOPES, id_token: "x.y.z" }));
    const grant = await exchangeAuthorizationCode({ code: "the-code", codeVerifier: "the-verifier", redirectUri: "https://app.example.org/settings/calendar/callback" });
    expect(grant).toMatchObject({ refreshToken: "r1", accessToken: "a1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(new URLSearchParams(String(init?.body)))).toEqual({
      grant_type: "authorization_code",
      code: "the-code",
      code_verifier: "the-verifier",
      client_id: "test-client-id",
      client_secret: "test-client-secret",
      redirect_uri: "https://app.example.org/settings/calendar/callback",
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    fetchMock.mockResolvedValueOnce(json({ error: "invalid_grant", error_description: "Bad code SECRET-DETAIL" }, 400));
    const failure = await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e);
    expect(failure).toMatchObject({ kind: "invalid_grant" });
    expect(JSON.stringify(failure) + String((failure as Error).message)).not.toContain("SECRET-DETAIL");
  });

  it("keeps Google's 4xx `error` as a safe enum plus the status, on the exchange and the refresh, and nothing else", async () => {
    await connectRow("1//refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const cases: [string, GoogleOAuthError][] = [
      ["invalid_client", "invalid_client"],
      ["redirect_uri_mismatch", "redirect_uri_mismatch"],
      ["unauthorized_client", "unauthorized_client"],
      ["invalid_request", "invalid_request"],
      ["unsupported_grant_type", "unsupported_grant_type"],
      ["access_denied", "access_denied"],
      ["sam@example.org", "other"],
    ];
    for (const [sent, expected] of cases) {
      fetchMock.mockReset().mockResolvedValue(json({ error: sent, error_description: "SECRET-DETAIL" }, 401));
      const failure = await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e);
      expect(failure).toMatchObject({ kind: "refused", detail: { status: 401, oauth: expected } });
      expect(googleErrorFields(failure)).toEqual({ kind: "refused", status: 401, oauth: expected });
      expect(JSON.stringify(failure) + String((failure as Error).message)).not.toMatch(/SECRET-DETAIL|sam@example/);
    }
    // The refresh shares the parser.
    fetchMock.mockReset().mockResolvedValue(json({ error: "invalid_client" }, 401));
    expect(googleErrorFields(await accessToken().catch((e: unknown) => e))).toEqual({ kind: "refused", status: 401, oauth: "invalid_client" });
    // invalid_grant keeps its kind; a non-JSON 4xx is "other"; 5xx and other errors carry no detail.
    fetchMock.mockReset().mockResolvedValue(json({ error: "invalid_grant" }, 400));
    expect(googleErrorFields(await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e))).toEqual({ kind: "invalid_grant", status: 400, oauth: "invalid_grant" });
    fetchMock.mockReset().mockResolvedValue(new Response("<html>nope</html>", { status: 400 }));
    expect(googleErrorFields(await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e))).toEqual({ kind: "refused", status: 400, oauth: "other" });
    expect(googleErrorFields(new GoogleCalendarError("unavailable"))).toEqual({ kind: "unavailable" });
    expect(googleErrorFields(new Error("x"))).toEqual({ kind: "unknown" });
  });

  it("maps 429, 5xx, a rate-limit 403, a timeout and a network error to unavailable (retried twice), other 403 to refused, 404 to not_found", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(async () => json({}, 429));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockReset().mockImplementation(async () => json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, 403));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockReset().mockImplementation(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });

    fetchMock.mockReset().mockImplementation(async () => json({ error: { errors: [{ reason: "forbidden" }] } }, 403));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "refused" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset().mockImplementation(async () => json({}, 404));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "not_found" });

    fetchMock.mockReset().mockImplementation(async () => json({}, 503));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("refreshes for each use (never stored), calls free/busy with the church time zone, and revokes with a form body", async () => {
    await connectRow("1//real-looking-refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(json({ access_token: "acc-1" }));
    fetchMock.mockResolvedValueOnce(json({ calendars: { primary: { busy: [{ start: "2026-12-17T15:00:00Z", end: "2026-12-17T16:00:00Z" }] } } }));
    const blocks = await freeBusy(new Date("2026-12-17T00:00:00Z"), new Date("2026-12-18T00:00:00Z"));
    expect(blocks).toHaveLength(1);
    const [refreshCall, busyCall] = fetchMock.mock.calls;
    expect(Object.fromEntries(new URLSearchParams(String(refreshCall[1]?.body)))).toMatchObject({ grant_type: "refresh_token", refresh_token: "1//real-looking-refresh" });
    expect(busyCall[0]).toBe("https://www.googleapis.com/calendar/v3/freeBusy");
    expect((busyCall[1]?.headers as Record<string, string>).authorization).toBe("Bearer acc-1");
    expect(JSON.parse(String(busyCall[1]?.body))).toEqual({ timeMin: "2026-12-17T00:00:00.000Z", timeMax: "2026-12-18T00:00:00.000Z", timeZone: "America/Chicago", items: [{ id: "primary" }] });
    // No access token is stored anywhere in the row.
    expect(Buffer.from((await rowOf()).refreshTokenSealed).toString("latin1")).not.toContain("acc-1");

    fetchMock.mockResolvedValueOnce(json({}));
    await revoke("1//real-looking-refresh");
    const [revokeUrl, revokeInit] = fetchMock.mock.calls.at(-1)!;
    expect(revokeUrl).toBe("https://oauth2.googleapis.com/revoke");
    expect(String(revokeInit?.body)).toBe("token=1%2F%2Freal-looking-refresh");
  });

  it("a refresh answer of invalid_grant sets Reconnect needed", async () => {
    const id = await connectRow();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: "invalid_grant" }, 400));
    await expect(freeBusy(new Date(), new Date())).rejects.toMatchObject({ kind: "invalid_grant" });
    expect(await getDb().select().from(calendarConnection).where(eq(calendarConnection.id, id))).toMatchObject([{ status: "reconnect_needed" }]);
  });
});
