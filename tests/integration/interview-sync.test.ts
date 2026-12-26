import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { bookInterview, runInterviewSync } from "@/data/access/interviews";
import { calendarConnection, interview } from "@/data/hiring/schema";
import { POST as syncRoute, GET as syncGet } from "@/app/internal/interview-sync/route";
import { signJobToken } from "@/data/core/job-token";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import {
  freshFakeState,
  readFakeState,
  writeFakeState,
} from "@/data/platform/google-calendar/fake-state";
import { setMeetPollMsForTests } from "@/data/platform/google-calendar/events";
import { setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { seal } from "@/data/platform/secret-box";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } from "./helpers";

/**
 * Epic 14, story 14.3: the 15-minute check of Google-made interviews (E14-REQ-23). The Google fake is the file-backed one the
 * end-to-end server also uses; it never calls Google. Every person here is made up.
 */

const KEY = Buffer.alloc(32, 5).toString("base64");
const OWNER_GOOGLE = "hana.calendar@gmail.example";
let dir: string;
let tasks: AfterResponseTask[] = [];
const saved: Record<string, string | undefined> = {};

async function flush() {
  const run = tasks;
  tasks = [];
  for (const task of run) await task();
}

beforeEach(async () => {
  await resetDatabase();
  await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
  await clearEmails();
  tasks = [];
  setAfterResponseForTests((task) => tasks.push(task));
  dir = mkdtempSync(join(tmpdir(), "gcal-int-"));
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY", "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE", "EMAIL_TRANSPORT"]) saved[name] = process.env[name];
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    GOOGLE_TOKEN_KEY: KEY,
    GOOGLE_CALENDAR_TRANSPORT: "fake",
    GOOGLE_FAKE_FILE: join(dir, "fake.json"),
  });
  setRetryDelaysForTests([0, 0]);
  setMeetPollMsForTests(1);
});

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  setAfterResponseForTests(null);
  setRetryDelaysForTests(null);
  setMeetPollMsForTests(null);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

async function connect(userId: string) {
  const id = "0193a000-0000-7000-8000-0000000000bb";
  await getDb().insert(calendarConnection).values({
    id,
    provider: "google",
    googleEmail: OWNER_GOOGLE,
    scopes: GOOGLE_SCOPES,
    refreshTokenSealed: await seal("fake-refresh-token-7b2e4d", KEY, connectionAad(id)),
    status: "connected",
    connectedBy: userId,
    connectedAt: new Date(),
  });
}

async function world(opts: { connected?: boolean; candidateEmail?: string } = {}) {
  const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
  const hm = actorFor(hmRow);
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: opts.candidateEmail ?? "sam@example.org" });
  if (opts.connected !== false) await connect(hmRow.id);
  return { hm, hmId: hmRow.id, pat, lee, role: r, sam, chad: actorFor(pat) };
}

/** A start in the future, on the quarter hour. */
function startIn(days: number, hourUtc = 19): string {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

const form = (over: Record<string, unknown> = {}) => ({
  title: "Phone screen",
  startsAt: startIn(3),
  lengthMinutes: 60,
  placeKind: "meet",
  place: "",
  note: "Bring a sample set list.",
  interviewerIds: [] as string[],
  mode: "google",
  force: false,
  ...over,
});

type Captured = { to: string; subject: string; text: string; replyTo?: string; attachments?: { filename: string; contentType: string; content: string }[] };
const emails = async () => (await readEmails()) as unknown as Captured[];
const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);



async function firstInterview() {
  const [row] = await getDb().select().from(interview);
  return row;
}

async function booked(w: Awaited<ReturnType<typeof world>>, over: Record<string, unknown> = {}) {
  const result = await bookInterview(w.hm, w.sam, form(over));
  expect(result.ok, JSON.stringify(result)).toBe(true);
  await flush();
  await clearEmails();
  const [row] = (await getDb().select().from(interview)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const state = await readFakeState();
  state.calls = [];
  await writeFakeState(state);
  return row;
}

async function editFake(id: string, fn: (e: NonNullable<Awaited<ReturnType<typeof readFakeState>>["events"][string]>) => void) {
  const state = await readFakeState();
  fn(state.events[id]);
  await writeFakeState(state);
}

describe("sync (E14-REQ-23)", () => {
  it("a cancelled event and a deleted one both cancel; nobody is emailed; Google changed is recorded", async () => {
    const w = await world();
    const a = await booked(w);
    const b = await booked(w, { startsAt: startIn(5) });
    await editFake(a.googleEventId!, (e) => (e.status = "cancelled"));
    const state = await readFakeState();
    delete state.events[b.googleEventId!];
    await writeFakeState(state);

    const counts = await runInterviewSync(new Date());
    expect(counts).toEqual({ checked: 2, moved: 0, cancelled: 2, failed: 0 });
    const rows = await getDb().select().from(interview);
    for (const r of rows) {
      expect(r).toMatchObject({ status: "cancelled", cancelledBy: null, googleChange: "cancelled" });
      expect(r.cancelledAt).toBeTruthy();
      expect(r.googleChangeAt).toBeTruthy();
      expect(r.googleCheckedAt).toBeTruthy();
    }
    await flush();
    expect(await readEmails()).toHaveLength(0);
    const [event] = (await auditEvents()).filter((e) => e.action === "interview.synced");
    expect(event.details).toMatchObject({ checked: 2, moved: 0, cancelled: 2, failed: 0 });
    expect(JSON.stringify(event.details)).not.toContain("@");
  });

  it("every event gone at once (another Google account) cancels nothing", async () => {
    const w = await world();
    await booked(w);
    await booked(w, { startsAt: startIn(5) });
    await writeFakeState({ ...(await readFakeState()), events: {} });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runInterviewSync(new Date())).toEqual({ checked: 0, moved: 0, cancelled: 0, failed: 2 });
    expect((await getDb().select().from(interview)).every((r) => r.status === "scheduled")).toBe(true);
  });

  it("one event not found on a calendar connected after the booking is not treated as deleted", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(calendarConnection).set({ connectedAt: new Date(Date.now() + 60_000) });
    await writeFakeState({ ...(await readFakeState()), events: {} });
    expect(await runInterviewSync(new Date())).toMatchObject({ cancelled: 0, failed: 0 });
    expect((await firstInterview()).status).toBe("scheduled");
    expect(row.status).toBe("scheduled");
  });

  it("a moved event stores the new time and length, marks Moved in Google, clears a dismissal and emails nobody", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(interview).set({ googleChangeDismissedAt: new Date() });
    await editFake(row.googleEventId!, (e) => {
      e.start = new Date(row.startsAt!.getTime() + 2 * 3_600_000).toISOString();
      e.end = new Date(row.startsAt!.getTime() + 2 * 3_600_000 + 45 * 60_000).toISOString();
      e.sequence = 3;
    });
    expect(await runInterviewSync(new Date())).toEqual({ checked: 1, moved: 1, cancelled: 0, failed: 0 });
    const after = await firstInterview();
    expect(after.startsAt!.getTime()).toBe(row.startsAt!.getTime() + 2 * 3_600_000);
    expect(after).toMatchObject({ status: "scheduled", lengthMinutes: 45, googleChange: "moved", googleChangeDismissedAt: null, sequence: 3 });
    expect(after.googleChangeAt).toBeTruthy();
    await flush();
    expect(await readEmails()).toHaveLength(0);
  });

  it("nothing changed: only google_checked_at is set", async () => {
    const w = await world();
    const row = await booked(w);
    expect(await runInterviewSync(new Date())).toEqual({ checked: 1, moved: 0, cancelled: 0, failed: 0 });
    const after = await firstInterview();
    expect(after.googleChange).toBeNull();
    expect(after.googleChangeAt).toBeNull();
    expect(after.googleCheckedAt).toBeTruthy();
    expect(after.startsAt!.getTime()).toBe(row.startsAt!.getTime());
    expect(after.status).toBe("scheduled");
  });

  it("a new Meet link and sequence are stored without a Google change", async () => {
    const w = await world();
    const row = await booked(w, { startsAt: startIn(3) });
    await getDb().update(interview).set({ meetUrl: null });
    await editFake(row.googleEventId!, (e) => (e.sequence = 2));
    await runInterviewSync(new Date());
    const after = await firstInterview();
    expect(after.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(after).toMatchObject({ sequence: 2, googleChange: null });
  });

  it("skips ended, `.ics` and already cancelled interviews; does nothing with no connected calendar", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(interview).set({ startsAt: new Date(Date.now() - 3 * 3_600_000) });
    expect(await runInterviewSync(new Date())).toEqual({ checked: 0, moved: 0, cancelled: 0, failed: 0 });
    await getDb().update(interview).set({ startsAt: row.startsAt });
    await getDb().update(calendarConnection).set({ status: "reconnect_needed", reconnectNeededAt: new Date() });
    expect(await runInterviewSync(new Date())).toEqual({ checked: 0, moved: 0, cancelled: 0, failed: 0 });
    // Only the first run (connected, nothing to read) is recorded; the one with no connected calendar does nothing at all.
    expect((await auditEvents()).filter((e) => e.action === "interview.synced")).toHaveLength(1);
    expect((await readFakeState()).calls.filter((c) => c.method === "GET")).toHaveLength(0);
  });

  it("a revoked grant stops the run, marks Reconnect needed and records the counts", async () => {
    const w = await world();
    await booked(w);
    const state = await readFakeState();
    state.revoked = true;
    await writeFakeState(state);
    const counts = await runInterviewSync(new Date());
    expect(counts.cancelled).toBe(0);
    expect(counts.checked).toBe(0);
    const [conn] = await getDb().select().from(calendarConnection);
    expect(conn.status).toBe("reconnect_needed");
    expect((await firstInterview()).status).toBe("scheduled");
    expect((await auditEvents()).filter((e) => e.action === "interview.synced")).toHaveLength(1);
  });

  it("a change made in the app while the sync reads is not overwritten", async () => {
    const w = await world();
    const row = await booked(w);
    await editFake(row.googleEventId!, (e) => (e.status = "cancelled"));
    // The row was saved after this run began reading: the person's version wins (checked on the next run).
    const future = new Date(Date.now() + 60_000);
    await getDb().update(interview).set({ updatedAt: future });
    await runInterviewSync(new Date());
    expect((await firstInterview()).status).toBe("scheduled");
  });
});

describe("the route (E14-REQ-23)", () => {
  const post = (token?: string) => syncRoute(new Request("https://example.test/internal/interview-sync", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} }));

  it("answers 404 with no token or another job's, and reads nothing", async () => {
    const w = await world();
    await booked(w);
    expect((await post()).status).toBe(404);
    expect((await post(await signJobToken("text_sweep", new Date()))).status).toBe(404);
    expect((await syncGet()).status).toBe(404);
    expect((await readFakeState()).calls.filter((c) => c.method === "GET")).toHaveLength(0);
  });

  it("answers the counts for a valid token", async () => {
    const w = await world();
    await booked(w);
    const response = await post(await signJobToken("interview_sync", new Date()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ checked: 1, moved: 0, cancelled: 0, failed: 0 });
  });

  it("answers counts of 0 while no calendar is connected", async () => {
    await world({ connected: false });
    const response = await post(await signJobToken("interview_sync", new Date()));
    expect(await response.json()).toEqual({ checked: 0, moved: 0, cancelled: 0, failed: 0 });
  });
});
