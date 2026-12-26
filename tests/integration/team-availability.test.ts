import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as callback } from "@/app/(staff)/settings/calendar/callback/route";
import { POST as connectOwn } from "@/app/(staff)/my-calendar/connect/route";
import { offerInterview } from "@/data/access/interview-offers";
import { bookInterview, loadScheduleData } from "@/data/access/interviews";
import { disconnectOwnCalendar, getTeamCalendars } from "@/data/access/staff-calendar";
import { calendarConnection, interview, staffCalendarConnection } from "@/data/hiring/schema";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import {
  freshFakeState,
  readFakeState,
  writeFakeState,
  type FakeState,
} from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { teamFreeBusy } from "@/data/platform/google-calendar/free-busy";
import { seal } from "@/data/platform/secret-box";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/** Epic 15, story 15.1: colleagues' free/busy, the unreadable rule and a person's own connection. Everyone here is made up. */

const KEY = Buffer.alloc(32, 5).toString("base64");
let dir: string;
const saved: Record<string, string | undefined> = {};

beforeEach(async () => {
  await resetDatabase();
  await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection", "staff_calendar_connection"`);
  setAfterResponseForTests(() => {});
  dir = mkdtempSync(join(tmpdir(), "gcal-team-"));
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY", "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE"]) saved[name] = process.env[name];
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    GOOGLE_TOKEN_KEY: KEY,
    GOOGLE_CALENDAR_TRANSPORT: "fake",
    GOOGLE_FAKE_FILE: join(dir, "fake.json"),
  });
  setRetryDelaysForTests([0, 0]);
});

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  setAfterResponseForTests(null);
  setRetryDelaysForTests(null);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

async function world() {
  const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
  const hm = actorFor(hmRow);
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
  const id = "0193a000-0000-7000-8000-0000000000bb";
  await getDb().insert(calendarConnection).values({
    id,
    provider: "google",
    googleEmail: "church.calendar@gmail.example",
    scopes: GOOGLE_SCOPES,
    refreshTokenSealed: await seal("fake-refresh-token-7b2e4d", KEY, connectionAad(id)),
    status: "connected",
    connectedBy: hmRow.id,
    connectedAt: new Date(),
  });
  return { hm, hmRow, pat, sam };
}

const fake = (over: Partial<FakeState>) => writeFakeState({ ...freshFakeState(), ...over });

const startsAt = (() => {
  const d = new Date(Date.now() + 3 * 86_400_000);
  d.setUTCHours(19, 0, 0, 0);
  return d.toISOString();
})();
const hourBusy = [{ start: startsAt, end: new Date(Date.parse(startsAt) + 3_600_000).toISOString() }];
const form = (patId: string, over: Record<string, unknown> = {}) => ({
  title: "Interview",
  startsAt,
  lengthMinutes: 60,
  placeKind: "in_person",
  place: "Office",
  note: "",
  interviewerIds: [patId],
  mode: "google",
  force: false,
  ...over,
});

describe("colleagues' free/busy (E15-REQ-01..03)", () => {
  it("a busy colleague and an unreadable one each stop a booking by name; nothing is saved; booking anyway is a choice", async () => {
    const { hm, pat, sam } = await world();
    await fake({ calendars: { "pat@example.org": { busy: hourBusy } } });
    expect(await bookInterview(hm, sam, form(pat.id))).toMatchObject({ ok: false, error: { code: "busy", message: "Pat Panel is busy then." } });
    await fake({ calendars: { "pat@example.org": { unreadable: true } } });
    expect(await bookInterview(hm, sam, form(pat.id))).toMatchObject({ ok: false, error: { code: "busy", message: "Couldn't read Pat Panel's calendar." } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect((await bookInterview(hm, sam, form(pat.id, { force: true }))).ok).toBe(true);
  });

  it("the dialog gets each colleague's blocks, or null when unreadable; open times aren't offered then", async () => {
    const { hm, pat, sam } = await world();
    await fake({ calendars: { "pat@example.org": { busy: hourBusy } } });
    const data = await loadScheduleData(hm, sam);
    expect(data.ok && data.data.team[pat.id]).toEqual([{ start: startsAt, end: new Date(Date.parse(startsAt) + 3_600_000).toISOString() }]);
    await fake({ calendars: { "pat@example.org": { unreadable: true } } });
    const blind = await loadScheduleData(hm, sam);
    expect(blind.ok && blind.data.team[pat.id]).toBeNull();
    const offered = await offerInterview(hm, sam, { ...form(pat.id), offerMode: "open", windowDays: 14, deliveredBy: "email", slots: [] });
    expect(offered).toMatchObject({ ok: false, error: { fields: { offerMode: expect.stringContaining("Pat Panel's calendar") } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });

  it("Google's per-calendar errors, a missing calendar and a bad block are all unknown, never free", async () => {
    await world();
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).includes("/token")
        ? Response.json({ access_token: "a" })
        : Response.json({
            calendars: {
              "free@example.org": { busy: [] },
              "no@example.org": { errors: [{ reason: "notFound" }], busy: [] },
              "bad@example.org": { busy: [{ start: "x" }] },
            },
          }),
    );
    const read = await teamFreeBusy(new Date(), new Date(Date.now() + 3600_000), ["free@example.org", "no@example.org", "bad@example.org", "gone@example.org"]);
    expect([...read.values()]).toEqual([[], null, null, null]);
  });
});

describe("a person's own calendar (E15-REQ-02, 04)", () => {
  async function connectAs(email: string, googleEmail: string) {
    const cookie = await signIn(email);
    const state = await readFakeState();
    await writeFakeState({ ...state, email: googleEmail });
    const started = await connectOwn(new Request(`${TEST_BASE_URL}/my-calendar/connect`, { method: "POST", headers: { cookie, origin: TEST_BASE_URL } }));
    const oauth = started.headers.getSetCookie()[0].split(";")[0];
    const target = new URL(started.headers.get("location")!);
    const back = await callback(
      new Request(`${TEST_BASE_URL}/settings/calendar/callback?${new URLSearchParams({ code: target.searchParams.get("code")!, state: target.searchParams.get("state")! })}`, {
        headers: { cookie: `${cookie}; ${oauth}` },
      }),
    );
    return back.headers.get("location");
  }

  it("an interviewer connects theirs; it is then read; a revoked one needs reconnecting and is unreadable again; disconnect removes it", async () => {
    const { hm, pat, sam } = await world();
    await fake({ calendars: { "pat@example.org": { unreadable: true } } });
    expect((await getTeamCalendars(hm))?.find((p) => p.id === pat.id)).toMatchObject({ status: "unreadable" });

    expect(await connectAs("pat@example.org", "pat.own@example.org")).toBe("/my-calendar?notice=connected");
    const [row] = await getDb().select().from(staffCalendarConnection);
    expect(row).toMatchObject({ userId: pat.id, googleEmail: "pat.own@example.org", status: "connected" });
    expect(Buffer.from(row.refreshTokenSealed).toString()).not.toContain("fake-refresh-token");
    expect((await getTeamCalendars(hm))?.find((p) => p.id === pat.id)).toMatchObject({ status: "read", by: "own" });

    const state = await readFakeState();
    await writeFakeState({ ...state, calendars: { ...state.calendars, "pat.own@example.org": { busy: hourBusy } } });
    expect(await bookInterview(hm, sam, form(pat.id))).toMatchObject({ ok: false, error: { message: "Pat Panel is busy then." } });

    await writeFakeState({ ...state, calendars: { ...state.calendars, "pat.own@example.org": { revoked: true } } });
    expect((await getTeamCalendars(hm))?.find((p) => p.id === pat.id)).toMatchObject({ status: "unreadable" });
    expect((await getDb().select().from(staffCalendarConnection))[0].status).toBe("reconnect_needed");

    expect(await disconnectOwnCalendar(actorFor(pat))).toMatchObject({ ok: true, data: { disconnected: true } });
    expect(await getDb().select().from(staffCalendarConnection)).toEqual([]);
    expect(JSON.stringify(await auditEvents())).not.toMatch(/fake-|pat\.own@/);
  });

  it("refuses the church's own Google account, so disconnecting can't cut the church connection", async () => {
    await world();
    expect(await connectAs("pat@example.org", "church.calendar@gmail.example")).toBe("/my-calendar?notice=church");
    expect(await getDb().select().from(staffCalendarConnection)).toEqual([]);
  });
});
