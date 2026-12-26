// Free/busy and the stored connection.

import { describe, expect, it } from "vitest";
import { FAKE_ACCESS_TOKEN, FAKE_REFRESH_TOKEN, FAKE_ROTATED_REFRESH_TOKEN, readFakeState, writeFakeState, freshFakeState } from "@/data/platform/google-calendar/fake-state";
import { GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { accessToken, connectionAad } from "@/data/platform/google-calendar/church-connection";
import { revoke } from "@/data/platform/google-calendar/authorization";
import { freeBusy } from "@/data/platform/google-calendar/free-busy";
import { setGoogleCalendarServiceForTests } from "@/data/platform/google-calendar/retrying-transport";
import { type GoogleTransport } from "@/data/platform/google-calendar/transport";
import { open } from "@/data/platform/secret-box";
import { auditEvents } from "./helpers";
import { KEY, connectRow, rowOf, setUpFile } from "./google-calendar-setup";

setUpFile();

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
