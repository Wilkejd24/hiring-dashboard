import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { GET as callback } from "@/app/(staff)/settings/calendar/callback/route";
import { POST as connect } from "@/app/(staff)/settings/calendar/connect/route";
import { completeCalendarConnection } from "@/data/access/calendar-connect"; import { disconnectCalendar, getCalendarPage } from "@/data/access/calendar";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import {
  FAKE_ACCESS_TOKEN,
  FAKE_CODE,
  FAKE_EMAIL,
  FAKE_REFRESH_TOKEN,
  freshFakeState,
  readFakeState,
  writeFakeState,
} from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { signOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { open } from "@/data/platform/secret-box";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const KEY = Buffer.alloc(32, 5).toString("base64");
const ENV = { GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret", GOOGLE_TOKEN_KEY: KEY };
const CALLBACK = `${TEST_BASE_URL}/settings/calendar/callback`;
let dir: string;
const saved: Record<string, string | undefined> = {};
let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;

beforeEach(async () => {
  await resetDatabase();
  await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection", "scheduling_settings"`);
  dir = mkdtempSync(join(tmpdir(), "gcal-conn-"));
  for (const name of [...Object.keys(ENV), "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE"]) saved[name] = process.env[name];
  Object.assign(process.env, ENV, { GOOGLE_CALENDAR_TRANSPORT: "fake", GOOGLE_FAKE_FILE: join(dir, "fake.json") });
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

async function people() {
  const hm = await addUser({ email: "hm@example.org", name: "Hannah Manager", appRole: "hiring_manager" });
  const hm2 = await addUser({ email: "hm2@example.org", name: "Other Manager", appRole: "hiring_manager" });
  const admin = await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" });
  const ian = await addUser({ email: "ian@example.org", name: "Ian Interviewer", appRole: "interviewer" });
  return { hm, hm2, admin, ian, cookies: { hm: await signIn(hm.email), hm2: await signIn(hm2.email), admin: await signIn(admin.email), ian: await signIn(ian.email) } };
}

const post = (cookie: string, extra: Record<string, string> = {}) =>
  connect(new Request(`${TEST_BASE_URL}/settings/calendar/connect`, { method: "POST", headers: { cookie, origin: TEST_BASE_URL, "sec-fetch-site": "same-origin", ...extra } }));

const setCookies = (response: Response) => response.headers.getSetCookie();
const oauthCookieValue = (response: Response) => setCookies(response).find((c) => c.startsWith("hd_gcal_oauth=") && !c.startsWith("hd_gcal_oauth=;"))?.split(";")[0].slice("hd_gcal_oauth=".length);

const comeBack = (session: string, oauth: string | undefined, query: Record<string, string>) =>
  callback(
    new Request(`${CALLBACK}?${new URLSearchParams(query)}`, {
      headers: { cookie: oauth ? `${session}; hd_gcal_oauth=${oauth}` : session, "sec-fetch-site": "cross-site" },
    }),
  );

async function rows() {
  return getDb().select().from(calendarConnection);
}

/** Connect through the route and the fake, as a browser would; returns the callback response. */
async function connectThrough(sessionCookie: string, query: Record<string, string> = {}) {
  const started = await post(sessionCookie);
  expect(started.status).toBe(303);
  const target = new URL(started.headers.get("location")!);
  return comeBack(sessionCookie, oauthCookieValue(started), { code: target.searchParams.get("code")!, state: target.searchParams.get("state")!, ...query });
}

const location = (response: Response) => response.headers.get("location") ?? "";

describe("a refused code exchange says why, safely (diagnostics)", () => {
  const cases = [
    ["invalid_client", 401, "invalid_client"],
    ["redirect_uri_mismatch", 400, "redirect_mismatch"],
    ["invalid_grant", 400, "expired"],
    ["invalid_request", 400, "failed"],
    ["something_new_google_added", 400, "failed"],
  ] as const;

  it.each(cases)("Google's %s (HTTP %i) logs the enum and status only and shows notice=%s", async (googleError, status, notice) => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    const { cookies } = await people();
    const secretText = "DESCRIPTION-WITH-SECRET sam@example.org";
    const started = await post(cookies.hm);
    const target = new URL(location(started));
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: googleError, error_description: secretText }), { status, headers: { "content-type": "application/json" } }),
    );
    const response = await comeBack(cookies.hm, oauthCookieValue(started), { code: "the-code", state: target.searchParams.get("state")! });
    expect(location(response)).toBe(`/settings/calendar?notice=${notice}`);
    const expectedOauth = googleError === "something_new_google_added" ? "other" : googleError;
    expect(warn).toHaveBeenCalledWith("calendar.connect_exchange_failed", { kind: googleError === "invalid_grant" ? "invalid_grant" : "refused", status, oauth: expectedOauth });
    expect(JSON.stringify([warn.mock.calls, error.mock.calls, await auditEvents()])).not.toContain("DESCRIPTION-WITH-SECRET");
    expect(await rows()).toEqual([]);
  });

  it("a 5xx or a dropped connection logs only the kind, with no status or oauth field", async () => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    const { cookies } = await people();
    const started = await post(cookies.hm);
    const target = new URL(location(started));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 503 }));
    const response = await comeBack(cookies.hm, oauthCookieValue(started), { code: "c", state: target.searchParams.get("state")! });
    expect(location(response)).toBe("/settings/calendar?notice=failed");
    expect(warn).toHaveBeenCalledWith("calendar.connect_exchange_failed", { kind: "unavailable" });
  });
});

describe("starting the flow (E14-REQ-02)", () => {
  it("answers 303 to Google with all ten parameters and an HttpOnly signed cookie whose verifier makes the challenge", async () => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    const { cookies } = await people();
    const response = await post(cookies.hm);
    expect(response.status).toBe(303);
    const url = new URL(location(response));
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.size).toBe(10);
    expect(url.searchParams.get("redirect_uri")).toBe(CALLBACK);
    expect(url.searchParams.get("scope")).toBe(GOOGLE_SCOPES);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const header = setCookies(response).find((c) => c.startsWith("hd_gcal_oauth="))!;
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);
    expect(header).toMatch(/Path=\/settings\/calendar/);
    expect(header).toMatch(/Max-Age=600/);
    expect(header).not.toMatch(/Secure/); // the test app URL is http
    const payload = JSON.parse(Buffer.from(oauthCookieValue(response)!.split(".")[0], "base64url").toString());
    expect(payload.s).toBe(url.searchParams.get("state"));
    const digest = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload.v))).toString("base64url");
    expect(digest).toBe(url.searchParams.get("code_challenge"));
    expect(payload.v).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("is POST from this app only, for a signed-in user with role.manage", async () => {
    const { cookies } = await people();
    expect((await post(cookies.hm, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(cookies.hm, { origin: "https://evil.example" })).status).toBe(403);
    // A browser's own form POST under Referrer-Policy: no-referrer: Origin is "null", Sec-Fetch-Site same-origin.
    expect((await post(cookies.hm, { origin: "null" })).status).toBe(303);
    expect((await post(cookies.hm, { origin: "null", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post("")).status).toBe(401);
    const interviewer = await post(cookies.ian);
    expect(interviewer.status).toBe(403);
    expect(setCookies(interviewer)).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "calendar.connect_started" && e.outcome === "refused")).toHaveLength(1);
  });

  it("without the Google secrets it sends nobody to Google and sets no cookie", async () => {
    const { cookies } = await people();
    delete process.env.GOOGLE_CLIENT_ID;
    const response = await post(cookies.hm);
    expect(location(response)).toBe("/settings/calendar?notice=not_set_up");
    expect(setCookies(response)).toEqual([]);
  });

  it("while connected: 'Disconnect the current calendar first', no redirect to Google", async () => {
    const { cookies } = await people();
    expect(location(await connectThrough(cookies.hm))).toBe("/settings/calendar?notice=connected");
    const again = await post(cookies.hm);
    expect(location(again)).toBe("/settings/calendar?notice=disconnect_first");
    expect(setCookies(again)).toEqual([]);
  });
});

describe("the callback (E14-REQ-03)", () => {
  it("stores one connected row with the email, scopes, user and time; the token is sealed; the cookie is cleared; calendar.connected is recorded", async () => {
    const { hm, cookies } = await people();
    const response = await connectThrough(cookies.hm);
    expect(response.status).toBe(303);
    expect(location(response)).toBe("/settings/calendar?notice=connected");
    expect(setCookies(response).find((c) => c.startsWith("hd_gcal_oauth="))).toMatch(/Max-Age=0/);

    const [row] = await rows();
    expect(row).toMatchObject({ provider: "google", googleEmail: FAKE_EMAIL, scopes: GOOGLE_SCOPES, status: "connected", connectedBy: hm.id, reconnectNeededAt: null, keyVersion: 1, singleton: true });
    expect(row.connectedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
    // Sealed: no token bytes; opens only with the key and this row's id; nothing else holds it.
    expect(Buffer.from(row.refreshTokenSealed).toString("latin1")).not.toContain("fake-refresh");
    expect(await open(row.refreshTokenSealed, KEY, connectionAad(row.id))).toBe(FAKE_REFRESH_TOKEN);
    expect(await open(row.refreshTokenSealed, KEY, connectionAad("0193a000-0000-7000-8000-000000000001"))).toBeNull();
    expect(await open(row.refreshTokenSealed, Buffer.alloc(32, 1).toString("base64"), connectionAad(row.id))).toBeNull();
    const dump = JSON.stringify(row);
    for (const secret of [FAKE_ACCESS_TOKEN, FAKE_CODE, "fake-signature"]) expect(dump).not.toContain(secret);

    const events = (await auditEvents()).filter((e) => e.action.startsWith("calendar."));
    expect(events.map((e) => [e.action, e.outcome])).toEqual([["calendar.connected", "allowed"]]);
    expect(events[0]).toMatchObject({ recordType: "calendar_connection", recordId: row.id, actorUserId: hm.id });
  });

  it("the page data names who connected and when, and only the connecting user and a user manager may disconnect", async () => {
    const { hm, hm2, admin, cookies } = await people();
    await connectThrough(cookies.hm);
    const mine = await getCalendarPage(actorFor(hm));
    expect(mine.configured).toBe(true);
    expect(mine.connection).toMatchObject({ status: "connected", googleEmail: FAKE_EMAIL, connectedByName: "Hannah Manager", canDisconnect: true });
    expect((await getCalendarPage(actorFor(hm2))).connection?.canDisconnect).toBe(false);
    expect((await getCalendarPage(actorFor(admin))).connection?.canDisconnect).toBe(true);
  });

  it("stores nothing, says 'Try connecting again' and clears the cookie for: a changed state, no cookie, an expired cookie, another user's cookie, a bad signature", async () => {
    const { hm, hm2, cookies } = await people();
    const started = await post(cookies.hm);
    const target = new URL(location(started));
    const oauth = oauthCookieValue(started)!;
    const good = { code: target.searchParams.get("code")!, state: target.searchParams.get("state")! };
    const old = await signOAuthCookie({ state: good.state, verifier: "v", userId: hm.id }, new Date(Date.now() - 20 * 60_000));
    const others = await signOAuthCookie({ state: good.state, verifier: "v", userId: hm2.id }, new Date());
    const attempts = [
      comeBack(cookies.hm, oauth, { ...good, state: "changed-state" }),
      comeBack(cookies.hm, undefined, good),
      comeBack(cookies.hm, old, good),
      comeBack(cookies.hm, others, good),
      comeBack(cookies.hm, oauth.slice(0, -10) + (oauth.at(-10) === "A" ? "B" : "A") + oauth.slice(-9), good),
    ];
    for (const attempt of attempts) {
      const response = await attempt;
      expect(location(response)).toBe("/settings/calendar?notice=failed");
      expect(setCookies(response).find((c) => c.startsWith("hd_gcal_oauth="))).toMatch(/Max-Age=0/);
    }
    expect(await rows()).toEqual([]);
    const failures = (await auditEvents()).filter((e) => e.action === "calendar.connect_failed");
    expect(failures).toHaveLength(5);
    expect(failures.map((f) => (f.details as { rule: string }).rule).sort()).toEqual(["state_cookie", "state_cookie", "state_cookie", "state_cookie", "state_mismatch"]);
    expect((await readFakeState()).calls.some((c) => c.path === "/token")).toBe(false);
  });

  it("access_denied from Google: 'Connection cancelled', nothing stored", async () => {
    const { cookies } = await people();
    const started = await post(cookies.hm);
    const state = new URL(location(started)).searchParams.get("state")!;
    const response = await comeBack(cookies.hm, oauthCookieValue(started), { error: "access_denied", state });
    expect(location(response)).toBe("/settings/calendar?notice=cancelled");
    expect(await rows()).toEqual([]);
  });

  it("a grant without the calendar scopes is revoked and not stored: 'Allow calendar access to connect'", async () => {
    const { cookies } = await people();
    await writeFakeState({ ...freshFakeState(), scope: "openid email" });
    const response = await connectThrough(cookies.hm);
    expect(location(response)).toBe("/settings/calendar?notice=scopes");
    expect(await rows()).toEqual([]);
    const revoked = (await readFakeState()).calls.filter((c) => c.path === "/revoke");
    expect(revoked).toHaveLength(1);
    expect(revoked[0].body).toEqual({ token: "[token]" });
    expect((await auditEvents()).filter((e) => e.action === "calendar.connect_failed").map((e) => e.details)).toEqual([{ rule: "scopes_missing" }]);
  });

  it("an answer with no refresh token is not stored: 'didn't give the app offline access'", async () => {
    const { cookies } = await people();
    await writeFakeState({ ...freshFakeState(), omitRefreshToken: true });
    const response = await connectThrough(cookies.hm);
    expect(location(response)).toBe("/settings/calendar?notice=offline");
    expect(await rows()).toEqual([]);
  });

  it("is refused for an interviewer (recorded) and sends a signed-out browser to sign in; a code is never trusted without the cookie", async () => {
    const { cookies } = await people();
    const refused = await comeBack(cookies.ian, undefined, { code: FAKE_CODE, state: "x" });
    expect(location(refused)).toBe("/settings/calendar");
    expect((await auditEvents()).filter((e) => e.action === "calendar.connected" && e.outcome === "refused")).toHaveLength(1);
    expect(location(await comeBack("", undefined, { code: FAKE_CODE, state: "x" }))).toBe("/sign-in");
    expect(await rows()).toEqual([]);
  });

  it("a connect that finishes after another connect already did refuses and leaves the live connection's grant alone", async () => {
    const { hm, cookies } = await people();
    await connectThrough(cookies.hm);
    const before = (await readFakeState()).calls.filter((c) => c.path === "/revoke").length;
    const cookie = await signOAuthCookie({ state: "s", verifier: "v", userId: hm.id }, new Date());
    const result = await completeCalendarConnection(actorFor(hm), { cookie, code: FAKE_CODE, state: "s", error: null, redirectUri: CALLBACK });
    expect(result).toEqual({ notice: "disconnect_first" });
    expect(await rows()).toHaveLength(1);
    expect((await readFakeState()).calls.filter((c) => c.path === "/revoke")).toHaveLength(before);
  });
});

describe("Reconnect needed and Reconnect (E14-REQ-04)", () => {
  it("Reconnect runs the same flow, replaces the sealed token, sets the row connected and records calendar.reconnected", async () => {
    const { hm, cookies } = await people();
    await connectThrough(cookies.hm);
    const [first] = await rows();
    await ownerDb().execute(sql`update calendar_connection set status = 'reconnect_needed', reconnect_needed_at = now()`);
    expect((await getCalendarPage(actorFor(hm))).connection?.status).toBe("reconnect_needed");

    const response = await connectThrough(cookies.hm);
    expect(location(response)).toBe("/settings/calendar?notice=connected");
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ status: "connected", reconnectNeededAt: null });
    expect(Buffer.from(all[0].refreshTokenSealed).equals(Buffer.from(first.refreshTokenSealed))).toBe(false);
    expect(await open(all[0].refreshTokenSealed, KEY, connectionAad(all[0].id))).toBe(FAKE_REFRESH_TOKEN);
    expect((await auditEvents()).filter((e) => e.action.startsWith("calendar.")).map((e) => e.action)).toEqual(["calendar.connected", "calendar.reconnected"]);
  });
});

describe("Reconnect is held to Disconnect's rule", () => {
  it("another hiring manager cannot take over a Reconnect-needed connection; the connector and an admin can", async () => {
    const { hm, hm2, admin, cookies } = await people();
    await connectThrough(cookies.hm);
    await ownerDb().execute(sql`update calendar_connection set status = 'reconnect_needed', reconnect_needed_at = now()`);
    expect(location(await post(cookies.hm2))).toBe("/settings/calendar?notice=not_connector");
    expect((await post(cookies.admin)).status).toBe(303);
    expect(location(await post(cookies.hm))).toContain("code=");
    const cookie = await signOAuthCookie({ state: "s", verifier: "v", userId: hm2.id }, new Date());
    expect(await completeCalendarConnection(actorFor(hm2), { cookie, code: FAKE_CODE, state: "s", error: null, redirectUri: CALLBACK })).toEqual({ notice: "not_connector" });
    expect((await rows())[0].connectedBy).toBe(hm.id);
  });
});

describe("Disconnect (E14-REQ-05)", () => {
  it("the connecting user: revoke is posted with the token (replaced in the record), the row is deleted, calendar.disconnected is recorded", async () => {
    const { hm, cookies } = await people();
    await connectThrough(cookies.hm);
    const [row] = await rows();
    const result = await disconnectCalendar(actorFor(hm));
    expect(result).toEqual({ ok: true, data: { disconnected: true } });
    expect(await rows()).toEqual([]);
    const calls = (await readFakeState()).calls.filter((c) => c.path === "/revoke");
    expect(calls).toEqual([{ method: "POST", path: "/revoke", query: {}, body: { token: "[token]" } }]);
    const events = (await auditEvents()).filter((e) => e.action === "calendar.disconnected");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", recordId: row.id, actorUserId: hm.id });
  });

  it("another hiring manager is refused and it is recorded; an admin may disconnect", async () => {
    const { hm2, admin, cookies } = await people();
    await connectThrough(cookies.hm);
    await expect(disconnectCalendar(actorFor(hm2))).rejects.toMatchObject({ code: "forbidden", rule: "not_connector" });
    expect(await rows()).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "calendar.disconnected" && e.outcome === "refused")).toHaveLength(1);
    expect(await disconnectCalendar(actorFor(admin))).toEqual({ ok: true, data: { disconnected: true } });
    expect(await rows()).toEqual([]);
  });

  it("a revoke that fails is logged by kind only and the row is deleted anyway", async () => {
    const { hm, cookies } = await people();
    await connectThrough(cookies.hm);
    await writeFakeState({ ...(await readFakeState()), revokeStatus: 500 });
    expect(await disconnectCalendar(actorFor(hm))).toEqual({ ok: true, data: { disconnected: true } });
    expect(await rows()).toEqual([]);
    expect(warn).toHaveBeenCalledWith("calendar.revoke_failed", { kind: "unavailable" });
  });

  it("with nothing connected it changes nothing", async () => {
    const { hm } = await people();
    expect(await disconnectCalendar(actorFor(hm))).toEqual({ ok: true, data: { disconnected: false } });
  });
});

describe("not set up (E14-REQ-07)", () => {
  it("with GOOGLE_TOKEN_KEY (or the client ID) missing the page data says so, and the settings still save", async () => {
    const { hm } = await people();
    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY"]) {
      const value = process.env[name];
      delete process.env[name];
      expect((await getCalendarPage(actorFor(hm))).configured, name).toBe(false);
      process.env[name] = value;
    }
    expect((await getCalendarPage(actorFor(hm))).configured).toBe(true);
    process.env.GOOGLE_TOKEN_KEY = "too-short";
    expect((await getCalendarPage(actorFor(hm))).configured).toBe(false);
    delete process.env.GOOGLE_CLIENT_ID;
    const { saveSchedulingSettings } = await import("@/data/access/calendar");
    const page = await getCalendarPage(actorFor(hm));
    expect(await saveSchedulingSettings(actorFor(hm), { ...page.settings, lengthMinutes: 45 })).toEqual({ ok: true, data: { changed: ["length_minutes"] } });
  });

  it("an interviewer is refused the page data and it is recorded", async () => {
    const { ian } = await people();
    await expect(getCalendarPage(actorFor(ian))).rejects.toMatchObject({ code: "forbidden" });
    expect((await auditEvents()).filter((e) => e.action === "calendar.viewed" && e.outcome === "refused")).toHaveLength(1);
  });
});

describe("no secret anywhere (E14-REQ-08, INV-9, INV-10)", () => {
  it("after connect, a failed connect, use and disconnect, no audit row and no log line holds a token, code, id_token, client secret or the Google address", async () => {
    const { hm, cookies } = await people();
    await connectThrough(cookies.hm);
    await comeBack(cookies.hm, undefined, { code: FAKE_CODE, state: "x" });
    await writeFakeState({ ...(await readFakeState()), revokeStatus: 500, revoked: false });
    const { freeBusy } = await import("@/data/platform/google-calendar/free-busy");
    await freeBusy(new Date(), new Date());
    await disconnectCalendar(actorFor(hm));

    const everything = JSON.stringify([await auditEvents(), warn.mock.calls, error.mock.calls]);
    for (const secret of [FAKE_REFRESH_TOKEN, FAKE_ACCESS_TOKEN, FAKE_CODE, "fake-signature", "test-client-secret", FAKE_EMAIL, "alg", KEY]) {
      expect(everything, secret).not.toContain(secret);
    }
    const names = (await auditEvents()).filter((e) => e.action.startsWith("calendar.")).map((e) => e.action);
    expect(names).toEqual(["calendar.connected", "calendar.connect_failed", "calendar.disconnected"]);
  });

  it("the seal in the row is the only place the refresh token lives", async () => {
    const { cookies } = await people();
    await connectThrough(cookies.hm);
    const dump = await getDb().execute(sql`select row_to_json(c)::text as t from calendar_connection c`);
    expect(String(dump.rows[0].t)).not.toContain(FAKE_REFRESH_TOKEN);
  });
});
