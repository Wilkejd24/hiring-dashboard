// Connecting a Google calendar.

import { describe, expect, it, vi } from "vitest";
import { completeCalendarConnection } from "@/data/access/calendar-connect";
import { getCalendarPage } from "@/data/access/calendar";
import { FAKE_ACCESS_TOKEN, FAKE_CODE, FAKE_EMAIL, FAKE_REFRESH_TOKEN, freshFakeState, readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { signOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { open } from "@/data/platform/secret-box";
import { actorFor, auditEvents } from "./helpers";
import {
  KEY,
  CALLBACK,
  warn,
  error,
  people,
  post,
  setCookies,
  oauthCookieValue,
  comeBack,
  rows,
  connectThrough,
  location,
  setUpFile,
} from "./calendar-connection-setup";

setUpFile();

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
