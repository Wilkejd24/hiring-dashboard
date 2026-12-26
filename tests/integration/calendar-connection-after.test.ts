// Reconnect, disconnect, not set up and no secret anywhere.

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { completeCalendarConnection } from "@/data/access/calendar-connect";
import { disconnectCalendar, getCalendarPage } from "@/data/access/calendar";
import { getDb } from "@/data/platform/db";
import { FAKE_ACCESS_TOKEN, FAKE_CODE, FAKE_EMAIL, FAKE_REFRESH_TOKEN, readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { signOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { open } from "@/data/platform/secret-box";
import { actorFor, auditEvents, ownerDb } from "./helpers";
import { KEY, CALLBACK, warn, error, people, post, comeBack, rows, connectThrough, location, setUpFile } from "./calendar-connection-setup";

setUpFile();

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
