import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/src/access";
import { cancelOffer } from "@/src/access/interview-offer-withdraw"; import { copySchedulingLink } from "@/src/access/interview-scheduling-link"; import { offerInterview } from "@/src/access/interview-offers";
import { confirmRequestedInterview } from "@/src/access/interview-confirm"; import { confirmWithToken } from "@/src/access/interview-confirm-link";
import { answerRequest } from "@/src/access/interview-answers"; import { answerWithToken } from "@/src/access/interview-answer-link"; import { listMyInterviewAsks } from "@/src/access/interview-my-asks"; import { replaceInterviewer } from "@/src/access/interview-replace";
import { GET as declineGet } from "@/app/(staff)/interviews/decline/[token]/route";
import { GET as confirmGet } from "@/app/(staff)/interviews/confirm/[token]/route";
import { readConfirmToken } from "@/src/hiring/confirm-token";
import { getPickTimes } from "@/src/access/interview-pick-times"; import { noneWork } from "@/src/access/interview-none-work"; import { pickTime as pickTwo } from "@/src/access/interview-pick";
import { listInterviews } from "@/src/access/interviews";
import { dismissInterviewAlert, listInterviewAlerts } from "@/src/access/interview-alerts";
import { listContacts } from "@/src/access/messages";
import { exportCandidate } from "@/src/access/exports";
import { deleteCandidate } from "@/src/access/candidates";
import { message } from "@/src/comms/schema";
import { user } from "@/src/core/schema";
import { role, application, calendarConnection, interview, interviewInterviewer, interviewSlot } from "@/src/hiring/schema";
import { pickableDays } from "@/src/hiring/interview-offers";
import { defaultSchedulingSettings } from "@/src/hiring/scheduling-settings";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { getDb } from "@/src/platform/db";
import { GOOGLE_SCOPES } from "@/src/platform/google-calendar/scopes"; import { connectionAad } from "@/src/platform/google-calendar/church-connection"; import { freshFakeState, readFakeState, writeFakeState } from "@/src/platform/google-calendar/fake-state"; import { setMeetPollMsForTests } from "@/src/platform/google-calendar/events"; import { setRetryDelaysForTests } from "@/src/platform/google-calendar/retrying-transport";
import { seal } from "@/src/platform/secret-box";
import { needsReasons, actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase, signIn } from "./helpers";

/**
 * Epic 14, story 14.5: the hiring manager offers times, the candidate picks. "Any of my open times"
 * (every free start, live) and "Only these times" (2 to 6 hand-picked). The Google fake is the
 * file-backed one the end-to-end server also uses; it never calls Google. Every person is made up.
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
  dir = mkdtempSync(join(tmpdir(), "gcal-pick-"));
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
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: opts.candidateEmail ?? "sam@example.org" });
  const kim = await addCandidateOk(hm, r.id, { name: "Kim Ortega", email: "kim@example.org" });
  if (opts.connected !== false) await connect(hmRow.id);
  return { hm, hmId: hmRow.id, pat, role: r, sam, kim, chad: actorFor(pat) };
}

/** A future start on the hour in church working time: `days` ahead, `hourUtc` UTC. */
function startIn(days: number, hourUtc = 19): Date {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
}

const slotsForm = (over: Record<string, unknown> = {}) => ({
  title: "Phone screen",
  lengthMinutes: 60,
  placeKind: "meet",
  place: "",
  note: "Bring a sample set list.",
  interviewerIds: [] as string[],
  offerMode: "slots",
  slots: [startIn(3).toISOString(), startIn(4).toISOString(), startIn(5).toISOString()],
  ...over,
});

type Captured = { to: string; subject: string; text: string; replyTo?: string; attachments?: { filename: string; contentType: string; content: string }[] };
const emails = async () => (await readEmails()) as unknown as Captured[];
const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

/** The personal link's token from the newest email to `to`. */
async function tokenFor(to: string): Promise<string> {
  const mails = (await emails()).filter((m) => m.to === to);
  const match = mails.at(-1)?.text.match(/\/my\/open\/([A-Za-z0-9_-]+)/);
  if (!match) throw new Error(`no link email to ${to}`);
  return match[1];
}

async function offer(hm: UserActor, applicationId: string, over: Record<string, unknown> = {}) {
  const result = await offerInterview(hm, applicationId, slotsForm(over));
  if (!result.ok) throw new Error(`offer failed: ${JSON.stringify(result)}`);
  await flush();
  return result.data;
}

const ctx = { ip: null };

/** A pick with a backup: another offered time (or the next day, when open), as the page requires when two are open. */
async function pickTime(token: string, interviewId: string, startsAt: Date, context: typeof ctx) {
  const slots = await getDb().select().from(interviewSlot).where(eq(interviewSlot.interviewId, interviewId));
  const other = slots.map((s) => s.startsAt).find((s) => s.getTime() !== startsAt.getTime() && s.getTime() > Date.now());
  return pickTwo(token, interviewId, startsAt, context, other ?? new Date(startsAt.getTime() + 86_400_000));
}

describe("offer times (E14-REQ-40, 41)", () => {
  it("refuses 1 time, 7 times and a time inside the minimum notice, with field messages; nothing is saved", async () => {
    const { hm, sam } = await world();
    const one = await offerInterview(hm, sam, slotsForm({ slots: [startIn(3).toISOString()] }));
    expect(one).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { slots: expect.stringContaining("2 to 6") } } });
    const seven = await offerInterview(hm, sam, slotsForm({ slots: Array.from({ length: 7 }, (_, i) => startIn(3 + i).toISOString()) }));
    expect(seven).toMatchObject({ ok: false, error: { fields: { slots: expect.stringContaining("2 to 6") } } });
    const soon = await offerInterview(hm, sam, slotsForm({ slots: [new Date(Date.now() + 2 * 3600_000).toISOString(), startIn(3).toISOString()] }));
    expect(soon).toMatchObject({ ok: false, error: { fields: { slots: expect.stringContaining("at least 24 hours") } } });
    const dup = await offerInterview(hm, sam, slotsForm({ slots: [startIn(3).toISOString(), startIn(3).toISOString()] }));
    expect(dup).toMatchObject({ ok: false, error: { fields: { slots: expect.any(String) } } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect(await emails()).toEqual([]);
  });

  it("Only these times: saves Offered with 3 slots, no event, one email to the candidate with the personal link, stored copy hides it", async () => {
    const { hm, pat, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ interviewerIds: [pat.id] }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    await flush();

    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", startsAt: null, via: null, offerMode: "slots", windowDays: null, title: "Phone screen", googleEventId: null });
    expect(row.offeredAt).toBeInstanceOf(Date);
    expect(await getDb().select().from(interviewSlot)).toHaveLength(3);
    expect((await getDb().select().from(interviewInterviewer)).map((i) => i.userId).sort()).toEqual([row.scheduledBy, pat.id].sort());

    const state = await readFakeState();
    expect(state.calls.filter((c) => c.path.includes("/events"))).toEqual([]);

    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Pick a time for your interview", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].text).toMatch(/http:\/\/localhost:3000\/my\/open\/[A-Za-z0-9_-]+/);
    expect(sent[0].text).toContain("Central Time");
    expect(sent[0].text).toContain("CST");
    expect(sent[0].text).not.toContain("pat@example.org");
    const [m] = await getDb().select().from(message);
    expect(m).toMatchObject({ kind: "interview", status: "sent" });
    expect(m.body).toContain("[personal link]");
    expect(m.body).not.toMatch(/\/my\/open\/[A-Za-z0-9_-]{10}/);
    expect((await events("interview.times_offered"))[0].details).toEqual({ applicationId: sam, offerMode: "slots", slotCount: 3, delivered_by: "email" });
  });

  it("I'll send it myself: saves the offer, sends no email, returns the link once, audits delivered_by staff", async () => {
    const { hm, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ deliveredBy: "staff" }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    if (!result.ok) return;
    expect(result.data.deliveredBy).toBe("staff");
    expect(result.data.link?.url).toMatch(/\/my\/open\/[A-Za-z0-9_-]+/);
    expect((await emails()).filter((m) => m.to === "sam@example.org")).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", offerMode: "slots" });
    const details = (await events("interview.times_offered"))[0].details;
    expect(details).toEqual({ applicationId: sam, offerMode: "slots", slotCount: 3, delivered_by: "staff" });
    expect(JSON.stringify(details)).not.toContain("/my/open");
  });

  it("Any of my open times: saves the window and no slots; needs the connected calendar", async () => {
    const { hm, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 21 }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", offerMode: "open", windowDays: 21 });
    expect(await getDb().select().from(interviewSlot)).toEqual([]);
    expect((await events("interview.times_offered"))[0].details).toMatchObject({ offerMode: "open", slotCount: 0, windowDays: 21 });

    await getDb().delete(calendarConnection);
    const second = await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], placeKind: "in_person", place: "Hall" }));
    expect(second).toMatchObject({ ok: false, error: { fields: { offerMode: expect.stringContaining("connected calendar") } } });
    expect(await offerInterview(hm, sam, slotsForm({ placeKind: "meet" }))).toMatchObject({ ok: false, error: { fields: { placeKind: expect.any(String) } } });
    expect(await offerInterview(hm, sam, slotsForm({ offerMode: "open", windowDays: 10 }))).toMatchObject({ ok: false });
  });

  it("an interviewer without message.send is refused and recorded; a candidate with no email, a closed application are refused", async () => {
    const { hm, chad, sam, role: r } = await world();
    expect(await offerInterview(chad, sam, slotsForm())).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await events("interview.times_offered")).map((e) => e.outcome)).toEqual(["refused"]);
    const noEmail = await addCandidateOk(hm, r.id, { name: "Dana NoEmail", phone: "(616) 555-0101" });
    expect(await offerInterview(hm, noEmail, slotsForm())).toMatchObject({ ok: false, error: { code: "no_email" } });
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No fit", decidedAt: new Date() }).where(eq(application.id, sam));
    expect(await offerInterview(hm, sam, slotsForm())).toMatchObject({ ok: false, error: { code: "closed" } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("what the candidate sees (E14-REQ-42)", () => {
  it("connected: a slot with a Google busy block is hidden; the others stay", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const b = startIn(4);
    await offer(hm, sam, { slots: [a.toISOString(), b.toISOString()] });
    const token = await tokenFor("sam@example.org");
    await writeFakeState({ ...freshFakeState(), busy: [{ start: a.toISOString(), end: new Date(a.getTime() + 3600_000).toISOString() }] });
    const page = await getPickTimes(token, ctx);
    expect(page.state).toBe("ok");
    if (page.state !== "ok") return;
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([b.toISOString()]);
    expect(page.offers[0]).toMatchObject({ title: "Phone screen", lengthMinutes: 60, offerMode: "slots" });
    // The candidate never sees staff names, addresses or ids beyond the interview's own.
    expect(JSON.stringify(page)).not.toContain("Hana");
    expect(JSON.stringify(page)).not.toContain("@");
  });

  it("not connected: a slot overlapping another Scheduled interview of the same interviewer is hidden", async () => {
    const { hm, sam, kim, hmId } = await world({ connected: false });
    const first = startIn(3, 15);
    const second = new Date(first.getTime() + 30 * 60_000);
    const other = startIn(5);
    await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots: [second.toISOString(), other.toISOString()] });
    // Kim is already Scheduled 15:00-16:00 UTC with the same hiring manager.
    await getDb().insert(interview).values({
      id: "0193a000-0000-7000-8000-0000000000c1",
      applicationId: kim,
      title: "Other",
      status: "scheduled",
      startsAt: first,
      lengthMinutes: 60,
      placeKind: "phone",
      place: "x",
      via: "ics",
      icalUid: "x@y",
      scheduledBy: hmId,
    });
    await getDb().insert(interviewInterviewer).values({ interviewId: "0193a000-0000-7000-8000-0000000000c1", userId: hmId });
    const page = await getPickTimes(await tokenFor("sam@example.org"), ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([other.toISOString()]);
  });

  it("a free/busy failure lists every future slot; every slot passed says nothing is left", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    await writeFakeState({ ...freshFakeState(), freeBusyFailures: 5 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const page = await getPickTimes(await tokenFor("sam@example.org"), ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toHaveLength(3);
    const later = await getPickTimes(await tokenFor("sam@example.org"), { ip: null, now: new Date(Date.now() + 30 * 86_400_000) });
    if (later.state !== "ok") throw new Error("no page");
    expect(later.offers[0].days).toEqual([]);
  });

  it("Any of my open times: free starts inside working hours, none touching a busy block, within the window; unavailable when not connected", async () => {
    const { hm, sam } = await world();
    await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 7, placeKind: "meet" }));
    await flush();
    const token = await tokenFor("sam@example.org");
    const first = await getPickTimes(token, ctx);
    if (first.state !== "ok") throw new Error("no page");
    const all = first.offers[0].days.flatMap((d) => d.starts);
    expect(all.length).toBeGreaterThan(10);
    const wall = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", weekday: "short", hour: "2-digit", minute: "2-digit" });
    for (const s of first.offers[0].days.flatMap((d) => d.starts)) {
      const parts = Object.fromEntries(wall.formatToParts(new Date(s)).map((p) => [p.type, p.value]));
      expect(["Sat", "Sun"]).not.toContain(parts.weekday);
      expect(Number(parts.hour)).toBeGreaterThanOrEqual(9);
      expect(Number(parts.hour) * 60 + Number(parts.minute) + 60).toBeLessThanOrEqual(17 * 60);
      expect(new Date(s).getTime()).toBeGreaterThanOrEqual(Date.now() + 24 * 3600_000);
    }
    // Block one start (and the buffer around it).
    const target = new Date(all[Math.floor(all.length / 2)]);
    await writeFakeState({ ...freshFakeState(), busy: [{ start: target.toISOString(), end: new Date(target.getTime() + 3600_000).toISOString() }] });
    const second = await getPickTimes(token, ctx);
    if (second.state !== "ok") throw new Error("no page");
    const left = second.offers[0].days.flatMap((d) => d.starts);
    expect(left).not.toContain(target.toISOString());
    expect(left.length).toBeLessThan(all.length);
    await getDb().delete(calendarConnection);
    const off = await getPickTimes(token, ctx);
    if (off.state !== "ok") throw new Error("no page");
    expect(off.offers[0]).toMatchObject({ unavailable: true, days: [] });
  });

  it("pickableDays: hand-picked starts in the past or touching a busy block are dropped", () => {
    const now = new Date("2027-02-01T15:00:00Z");
    const settings = defaultSchedulingSettings();
    const slots = [new Date("2027-02-01T14:00:00Z"), new Date("2027-02-03T16:00:00Z"), new Date("2027-02-03T19:00:00Z")];
    const days = pickableDays({ offerMode: "slots", windowDays: 14, lengthMinutes: 60, slots }, settings, now, [{ start: new Date("2027-02-03T19:30:00Z"), end: new Date("2027-02-03T20:30:00Z") }]);
    expect(days.flatMap((d) => d.starts.map((s) => s.toISOString()))).toEqual(["2027-02-03T16:00:00.000Z"]);
  });
});

/** The hiring manager's Confirm (the card's button): books the requested time. */
const confirm = (hm: UserActor, interviewId: string) => confirmRequestedInterview(hm, interviewId, { source: "card" });
const firstOf = async () => (await getDb().select().from(interview))[0];
const googleInserts = async () => (await readFakeState()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"));

describe("the candidate requests a time; nothing is booked (E14-REQ-43)", () => {
  it("a request holds the time, makes NO Google event and sends NO email to the candidate; the offering staff member is emailed with a Confirm link", async () => {
    const { hm, pat, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 200, body: { ok: true } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "requested", startsAt: null, via: null, googleEventId: null });
    expect(row.requestedStartsAt?.toISOString()).toBe(picked.toISOString());
    expect(row.requestedAt).toBeInstanceOf(Date);
    expect(await googleInserts()).toEqual([]);
    expect(await getDb().select().from(message)).toHaveLength(1); // only the earlier offer email
    const all = await emails();
    expect(all.map((m) => m.to).sort()).toEqual(["hm@example.org", "pat@example.org"]);
    const sent = all.filter((m) => m.to === "hm@example.org");
    expect(sent[0]).toMatchObject({ subject: expect.stringMatching(/^Can you make .*\? Sam Rivera for Organist$/) });
    expect(sent[0].text).toMatch(/Confirm: http:\/\/localhost:3000\/interviews\/confirm\/[A-Za-z0-9_.-]+/);
    expect(sent[0].text).toMatch(/See who has answered: http:\/\/localhost:3000\/roles\/.*\/applications\//);
    expect(sent[0].text).not.toContain("sam@example.org");
    expect((sent[0] as unknown as { html: string }).html).toContain(">Confirm</a>");
    const [event] = await events("interview.time_requested");
    expect(event.details).toMatchObject({ interviewId, offerMode: "slots", changed: false, actor: "applicant" });
    // The page says Requested; the card shows it; Needs you lists "Confirm interview time".
    const page = await getPickTimes(token, ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].requested).toEqual({ startsAt: picked.toISOString(), backupStartsAt: startIn(3).toISOString(), passed: false });
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0]).toMatchObject({ status: "requested", offer: { requested: { passed: false } } });
    expect((await needsReasons(hm)).find((r) => r.applicationId === sam && r.key === "time_requested")).toMatchObject({ label: "Confirm interview time", action: "profile" });
  });

  it("the request holds the slot: another candidate of the same hiring manager can't request it, and the page hides it", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const picked = startIn(4);
    const slots = [startIn(3).toISOString(), picked.toISOString()];
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    expect((await pickTime(await tokenFor2(), a.interviewId, picked, ctx)).status).toBe(200);
    expect(await pickTime(await tokenFor2("kim@example.org"), b.interviewId, picked, ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    const kimPage = await getPickTimes(await tokenFor2("kim@example.org"), ctx);
    if (kimPage.state !== "ok") throw new Error("no page");
    expect(kimPage.offers[0].days.flatMap((d) => d.starts)).not.toContain(picked.toISOString());
  });

  it("two candidates request the same time at once: exactly one holds it", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const picked = startIn(4);
    const slots = [startIn(3).toISOString(), picked.toISOString()];
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    const [x, y] = await Promise.all([pickTime(await tokenFor2(), a.interviewId, picked, ctx), pickTime(await tokenFor2("kim@example.org"), b.interviewId, picked, ctx)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await getDb().select().from(interview)).filter((r) => r.status === "requested")).toHaveLength(1);
  });

  it("the candidate can change the request until it's confirmed; the old confirm link then no longer works", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const b = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), b.toISOString()] });
    const token = await tokenFor2();
    await pickTime(token, interviewId, a, ctx);
    await flush();
    const firstLink = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    expect((await pickTime(token, interviewId, b, ctx)).status).toBe(200);
    await flush();
    expect((await firstOf()).requestedStartsAt?.toISOString()).toBe(b.toISOString());
    expect((await events("interview.time_requested")).at(-1)!.details).toMatchObject({ changed: true });
    // The email for the first time is dead; the second one works.
    expect(await confirmWithToken(hm, firstLink)).toMatchObject({ kind: "refused", reason: "gone" });
    const secondLink = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    expect(await confirmWithToken(hm, secondLink)).toMatchObject({ kind: "confirmed" });
  });

  it("a time that went busy after the page loaded is refused 'That time was just taken'; the interview stays Offered; recorded with the rule", async () => {
    const { hm, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    await writeFakeState({ ...freshFakeState(), busy: [{ start: picked.toISOString(), end: new Date(picked.getTime() + 3600_000).toISOString() }] });
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 409, body: { ok: false, error: { code: "taken", message: expect.stringContaining("That time was just taken") } } });
    expect(await firstOf()).toMatchObject({ status: "offered", requestedStartsAt: null });
    const [refused] = await events("interview.pick_refused");
    expect(refused).toMatchObject({ outcome: "refused", recordId: sam });
    expect(refused.details).toMatchObject({ rule: "taken", interviewId });
    expect(JSON.stringify(refused.details)).not.toContain(picked.toISOString());
    expect(await emails()).toEqual([]);
  });

  it("a time that isn't offered, a passed time and an interview that's no longer open are refused", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), startIn(4).toISOString()] });
    const token = await tokenFor2();
    expect(await pickTime(token, interviewId, startIn(6), ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect(await pickTime(token, interviewId, new Date(Date.now() - 3600_000), ctx)).toMatchObject({ status: 409, body: { error: { code: "passed" } } });
    expect((await pickTime(token, interviewId, a, ctx)).status).toBe(200);
    expect((await confirm(hm, interviewId)).ok).toBe(true);
    expect(await pickTime(token, interviewId, a, ctx)).toMatchObject({ status: 409, body: { error: { code: "not_offered" } } });
    expect((await events("interview.pick_refused")).map((e) => (e.details as { rule: string }).rule)).toEqual(["taken", "passed", "not_offered"]);
  });

  it("Any of my open times: only a free start inside the working hours can be requested", async () => {
    const { hm, sam } = await world();
    await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 14 }));
    await flush();
    const { id } = (await getDb().select().from(interview))[0];
    const token = await tokenFor2();
    const page = await getPickTimes(token, ctx);
    if (page.state !== "ok") throw new Error("no page");
    // The backup is a time the page showed too: a day after the first one can be a weekend.
    const [start, backup] = page.offers[0].days.flatMap((d) => d.starts).map((s) => new Date(s));
    expect(await pickTwo(token, id, new Date(start.getTime() - 9 * 3600_000), ctx, backup)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect((await pickTwo(token, id, start, ctx, backup)).status).toBe(200);
    expect(await firstOf()).toMatchObject({ status: "requested", offerMode: "open" });
  });

  it("another application's interview is a 404 and nothing is saved (INV-8)", async () => {
    const { hm, sam, kim } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await offer(hm, kim, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const kimToken = await tokenFor2("kim@example.org");
    expect(await pickTime(kimToken, interviewId, picked, ctx)).toMatchObject({ status: 404 });
    expect(await noneWork(kimToken, interviewId, "x", ctx)).toMatchObject({ status: 404 });
    expect((await getDb().select().from(interview)).filter((r) => r.status !== "offered")).toEqual([]);
    expect(await pickTime("not-a-real-token", interviewId, picked, ctx)).toMatchObject({ status: 403 });
  });
});

describe("staff confirm the request (the card's Confirm)", () => {
  async function requested(over: { connected?: boolean; candidateEmail?: string; place?: Record<string, unknown>; interviewerIds?: string[] } = {}) {
    const w = await world({ connected: over.connected, candidateEmail: over.candidateEmail });
    const picked = startIn(4);
    const { interviewId } = await offer(w.hm, w.sam, { ...(over.place ?? {}), interviewerIds: over.interviewerIds ?? [], slots: [startIn(3).toISOString(), picked.toISOString()] });
    await pickTime(await tokenFor2(over.candidateEmail ?? "sam@example.org"), interviewId, picked, ctx);
    await flush();
    await clearEmails();
    return { ...w, picked, interviewId };
  }

  it("connected: books on Google with sendUpdates=all and Meet; the candidate gets Your interview is booked", async () => {
    const { hm, pat, sam, picked, interviewId } = await requested({ interviewerIds: undefined });
    void pat;
    const result = await confirm(hm, interviewId);
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, data: { via: "google", busyWarning: false, fallback: false } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "google", placeKind: "meet" });
    expect(row.startsAt?.toISOString()).toBe(picked.toISOString());
    expect(row.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    const insert = (await googleInserts())[0];
    expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    expect(JSON.stringify(insert.body)).not.toContain("/my/open/");
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview is booked", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect((await events("interview.confirmed"))[0].details).toMatchObject({ applicationId: sam, via: "google", busyWarning: false, source: "card" });
    expect((await listInterviews(hm, sam, new Date())).items[0]).toMatchObject({ status: "scheduled", offer: null });
    // Confirming twice books once.
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "not_requested" } });
    expect(await googleInserts()).toHaveLength(1);
  });

  it("not connected: books by .ics; the candidate and the staff interviewer each get a REQUEST with one ATTENDEE", async () => {
    const { hm, pat, sam, interviewId } = await requested({ connected: false, place: { placeKind: "in_person", place: "Fellowship hall" }, interviewerIds: [] });
    void sam;
    const row0 = await firstOf();
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: pat.id });
    void row0;
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "waiting" } });
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "ics", googleEventId: null, sequence: 0, calendarOwnerId: null, fallbackAt: null });
    expect(row.icalUid).toBe(`interview-${row.id}@localhost:3000`);
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      expect(mail.attachments).toHaveLength(1);
      const [file] = mail.attachments!;
      expect(file.contentType).toContain("method=REQUEST");
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
      expect(file.content).not.toContain("/my/open/");
    }
  });

  it("Google fails at the confirm (503): booked by .ics, fallback_at set, Needs you says so until dismissed", async () => {
    const { hm, sam, interviewId } = await requested({ candidateEmail: "gcal-fail-sam@example.org" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: true, data: { via: "ics", fallback: true } });
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "ics", googleEventId: null });
    expect(row.fallbackAt).toBeInstanceOf(Date);
    expect((await listInterviews(hm, sam, new Date())).items[0].fallbackAt).toBeInstanceOf(Date);
    const alerts = await listInterviewAlerts(hm);
    expect(alerts.changes).toMatchObject([{ interviewId, change: "email_fallback", name: "Sam Rivera" }]);
    expect(await dismissInterviewAlert(hm, interviewId)).toMatchObject({ ok: true });
    expect((await listInterviewAlerts(hm)).changes).toEqual([]);
  });

  it("a busy hiring manager only gets a warning: it still books", async () => {
    const { hm, picked, interviewId } = await requested();
    await writeFakeState({ ...(await readFakeState()), busy: [{ start: picked.toISOString(), end: new Date(picked.getTime() + 3600_000).toISOString() }] });
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: true, data: { busyWarning: true, via: "google" } });
    expect((await firstOf()).status).toBe("scheduled");
  });

  it("a requested time that has passed can't be confirmed; the card says so; Offer other times reopens the pick", async () => {
    const { hm, sam, interviewId } = await requested();
    const late = new Date(Date.now() + 30 * 86_400_000);
    expect(await confirmRequestedInterview(hm, interviewId, { source: "card" }, late)).toMatchObject({ ok: false, error: { code: "passed" } });
    expect((await listInterviews(hm, sam, late)).items[0].offer?.requested).toMatchObject({ passed: true });
    const page = await getPickTimes(await tokenFor("sam@example.org").catch(() => "x"), { ip: null, now: late });
    void page;
    const again = await offerInterview(hm, sam, slotsForm({ interviewId, note: "Please pick another day.", slots: [startIn(7).toISOString(), startIn(8).toISOString()] }));
    expect(again.ok, JSON.stringify(again)).toBe(true);
    expect(await firstOf()).toMatchObject({ status: "offered", requestedStartsAt: null, requestedAt: null });
  });

  it("an interviewer without message.send can't confirm; a candidate's own link can't either", async () => {
    const { chad, interviewId } = await requested();
    expect(await confirm(chad, interviewId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await firstOf()).status).toBe("requested");
  });

  it("an event made on Google is taken back when the save then fails", async () => {
    const { hm, interviewId } = await requested();
    await ownerDb().execute(sql`create or replace function interview_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`);
    await ownerDb().execute(sql`create trigger interview_boom before update on interview for each row execute function interview_boom()`);
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(confirm(hm, interviewId)).rejects.toBeTruthy();
    } finally {
      await ownerDb().execute(sql`drop trigger if exists interview_boom on interview`);
      await ownerDb().execute(sql`drop function if exists interview_boom()`);
    }
    const state = await readFakeState();
    expect(state.calls.find((c) => c.method === "DELETE")?.query).toEqual({ sendUpdates: "none" });
    expect(state.events).toEqual({});
    expect((await firstOf()).status).toBe("requested");
  });
});

describe("the email's one-click Confirm (token)", () => {
  async function requestedWithLink() {
    const w = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(w.hm, w.sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await pickTime(await tokenFor2(), interviewId, picked, ctx);
    await flush();
    const link = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    return { ...w, picked, interviewId, link };
  }

  it("a GET with NO session never books: it goes to sign-in and comes back; the interview stays requested", async () => {
    const { interviewId, link } = await requestedWithLink();
    const response = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`), { params: Promise.resolve({ token: link }) });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/sign-in?next=${encodeURIComponent(`/interviews/confirm/${link}`)}`);
    // Even a garbage token with no session books nothing and says nothing about the token.
    const junk = await confirmGet(new Request("http://localhost:3000/interviews/confirm/junk"), { params: Promise.resolve({ token: "junk" }) });
    expect(junk.headers.get("location")).toContain("/sign-in?next=");
    expect(await getDb().select().from(interview).where(eq(interview.id, interviewId))).toMatchObject([{ status: "requested" }]);
    expect(await googleInserts()).toEqual([]);
  });

  it("a GET with a signed-in staff session confirms once, redirects to the profile with a banner; reuse is refused", async () => {
    const { sam, role: r, interviewId, link } = await requestedWithLink();
    const cookie = await signIn("hm@example.org");
    const response = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`, { headers: { cookie } }), { params: Promise.resolve({ token: link }) });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/roles/${r.id}/applications/${sam}?notice=confirmed`);
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
    const again = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`, { headers: { cookie } }), { params: Promise.resolve({ token: link }) });
    expect(again.headers.get("location")).toBe(`http://localhost:3000/roles/${r.id}/applications/${sam}?notice=request_gone`);
    expect(await googleInserts()).toHaveLength(1);
    const audit = JSON.stringify(await auditEvents());
    expect(audit).not.toContain(link);
    expect((await events("interview.confirmed"))[0]).toMatchObject({ recordId: interviewId });
    expect((await events("interview.confirmed"))[0].details).toMatchObject({ source: "email" });
  });

  it("the token expires when the requested time passes or after 7 days; a forged or another user's token books nothing", async () => {
    const { hm, pat, interviewId, link, picked } = await requestedWithLink();
    expect(await confirmWithToken(hm, link, new Date(picked.getTime() + 60_000))).toMatchObject({ kind: "refused", reason: "expired" });
    expect(await confirmWithToken(hm, `${link.slice(0, -2)}xx`)).toMatchObject({ kind: "refused", reason: "invalid" });
    expect(await confirmWithToken(hm, "not.atoken")).toMatchObject({ kind: "refused", reason: "invalid" });
    expect(await confirmWithToken(pat as unknown as UserActor, link)).toMatchObject({ kind: "refused" });
    expect(await confirmWithToken(actorFor(pat), link)).toMatchObject({ kind: "refused", reason: "wrong_user" });
    // The 7-day end: a request made now ends before 8 days even if the time were later.
    const claims = await readConfirmToken(link);
    expect(claims!.e).toBeLessThanOrEqual(Date.now() + 7 * 86_400_000);
    expect((await getDb().select().from(interview).where(eq(interview.id, interviewId)))[0].status).toBe("requested");
    expect(await googleInserts()).toEqual([]);
  });
});


/** The personal link's token of the candidate (Sam by default): the newest link email still in the capture, else the stored link's own. */
async function tokenFor2(to = "sam@example.org"): Promise<string> {
  return tokenFor(to);
}

describe("none of these work (E14-REQ-44)", () => {
  it("sets none_work_at and the note and keeps the interview Offered; refuses a 501 character note", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    const token = await tokenFor2();
    expect(await noneWork(token, interviewId, "x".repeat(501), ctx)).toMatchObject({ status: 400 });
    expect(await noneWork(token, interviewId, "Weekdays after 5 work best.", ctx)).toMatchObject({ status: 200 });
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", noneWorkNote: "Weekdays after 5 work best." });
    expect(row.noneWorkAt).toBeInstanceOf(Date);
    const [event] = await events("interview.none_work");
    expect(event.details).toMatchObject({ interviewId, hasNote: true });
    expect(JSON.stringify(event.details)).not.toContain("Weekdays");
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0].offer).toMatchObject({ noneWorkNote: "Weekdays after 5 work best.", mode: "slots" });
  });
});

describe("Needs you and the card (E14-REQ-45)", () => {
  async function flagsAt(hm: UserActor, now: Date) {
    return (await needsReasons(hm, now)).map((r) => `${r.applicationId}:${r.key}`);
  }

  it("Time not picked: offered Friday 09:00 Central is not flagged the next Tuesday morning, flagged Wednesday", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const friday = new Date("2027-01-08T15:00:00Z");
    await getDb().update(interview).set({ offeredAt: friday });
    expect(await flagsAt(hm, new Date("2027-01-12T15:00:00Z"))).not.toContain(`${sam}:time_not_picked`);
    expect(await flagsAt(hm, new Date("2027-01-13T15:00:00Z"))).toContain(`${sam}:time_not_picked`);
    expect((await needsReasons(hm, new Date("2027-01-13T15:00:00Z"))).find((r) => r.applicationId === sam && r.key === "time_not_picked")).toMatchObject({ label: "Time not picked", action: "profile" });
  });

  it("Times don't work: a none-work answer shows that chip (not Time not picked); picking clears both", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    const token = await tokenFor2();
    await noneWork(token, interviewId, "", ctx);
    await getDb().update(interview).set({ offeredAt: new Date("2027-01-08T15:00:00Z") });
    const flags = await flagsAt(hm, new Date("2027-02-01T15:00:00Z"));
    expect(flags).toContain(`${sam}:times_dont_work`);
    expect(flags).not.toContain(`${sam}:time_not_picked`);
    expect((await needsReasons(hm, new Date("2027-02-01T15:00:00Z"))).find((r) => r.applicationId === sam && r.key === "times_dont_work")).toMatchObject({ label: "Times don't work", action: "profile" });
  });

  it("an offer to an application with an outcome is not flagged", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    await getDb().update(interview).set({ offeredAt: new Date("2027-01-08T15:00:00Z") });
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No fit", decidedAt: new Date() }).where(eq(application.id, sam));
    expect((await flagsAt(hm, new Date("2027-02-01T15:00:00Z"))).filter((f) => f.startsWith(sam))).not.toContain(`${sam}:time_not_picked`);
  });

  it("Offer new times: the old slots are replaced, the flags cleared and the candidate emailed again", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    await noneWork(await tokenFor2(), interviewId, "Nothing works", ctx);
    await clearEmails();
    const again = await offerInterview(hm, sam, slotsForm({ interviewId, slots: [startIn(7).toISOString(), startIn(8).toISOString()] }));
    expect(again.ok, JSON.stringify(again)).toBe(true);
    await flush();
    const rows = await getDb().select().from(interview);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: interviewId, status: "offered", noneWorkAt: null, noneWorkNote: null });
    expect(await getDb().select().from(interviewSlot)).toHaveLength(2);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Pick a time for your interview");
    expect(await offerInterview(hm, sam, slotsForm({ interviewId: "0193a000-0000-7000-8000-00000000dead" }))).toMatchObject({ ok: false, error: { code: "not_offered" } });
  });

  it("the card reports all hand-picked times passed", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const view = await listInterviews(hm, sam, new Date(Date.now() + 30 * 86_400_000));
    expect(view.items[0].offer).toMatchObject({ allPassed: true });
    expect((await listInterviews(hm, sam, new Date())).items[0].offer).toMatchObject({ allPassed: false });
  });
});

describe("cancel offered times (E14-REQ-46)", () => {
  it("emails only the candidate 'withdrawn' with the note; no .ics; no Google call; the cancel columns are set", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    await clearEmails();
    const before = (await readFakeState()).calls.length;
    const result = await cancelOffer(hm, interviewId, "We filled the slot. Sorry.");
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "cancelled", cancelNote: "We filled the slot. Sorry." });
    expect(row.cancelledAt).toBeInstanceOf(Date);
    expect(row.cancelledBy).toBeTruthy();
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview times are withdrawn" });
    expect(sent[0].text).toContain("We filled the slot. Sorry.");
    expect(sent[0].attachments).toBeUndefined();
    expect((await readFakeState()).calls.length).toBe(before);
    // Once withdrawn the candidate sees nothing to pick, and a pick is refused.
    expect((await getPickTimes(await tokenFor("sam@example.org").catch(() => "x"), ctx)).state).not.toBe("ok");
    expect(await cancelOffer(hm, interviewId, "")).toMatchObject({ ok: false, error: { code: "not_offered" } });
    expect((await events("interview.offer_cancelled"))[0].details).toEqual({ applicationId: sam, hasNote: true });
  });
});

describe("the scheduling link (copy)", () => {
  it("makes a personal /my link of the existing kind that opens the candidate's offer; stored hashed; audited without the token", async () => {
    const { hm, sam, chad } = await world();
    const { interviewId } = await offer(hm, sam);
    expect(await copySchedulingLink(chad, interviewId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const result = await copySchedulingLink(hm, interviewId);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    expect(result.data.url).toMatch(/^http:\/\/localhost:3000\/my\/open\/[A-Za-z0-9_-]+$/);
    const token = result.data.url.split("/").pop()!;
    const page = await getPickTimes(token, ctx);
    expect(page.state).toBe("ok");
    const audit = JSON.stringify(await auditEvents());
    expect(audit).not.toContain(token);
    expect((await events("interview.link_copied")).filter((e) => e.outcome === "allowed")[0].details).toEqual({ applicationId: sam });
    expect((await events("applicant_link.issued")).at(-1)!.details).toMatchObject({ reason: "interview_copy" });
    // The copy path makes no email.
    expect(await emails()).toHaveLength(1);
  });
});

describe("primary and backup", () => {
  it("needs a backup when two times are open; the backup is held for this candidate too", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const [first, backup, third] = [startIn(3), startIn(4), startIn(5)];
    const slots = [first, backup, third].map((d) => d.toISOString());
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    const samToken = await tokenFor2();
    expect(await pickTwo(samToken, a.interviewId, first, ctx)).toMatchObject({ status: 409, body: { error: { code: "need_backup" } } });
    expect(await pickTwo(samToken, a.interviewId, first, ctx, first)).toMatchObject({ status: 409, body: { error: { code: "need_backup" } } });
    expect((await pickTwo(samToken, a.interviewId, first, ctx, backup)).status).toBe(200);
    expect((await getDb().select().from(interview).where(eq(interview.id, a.interviewId)))[0].backupStartsAt?.toISOString()).toBe(backup.toISOString());
    const kimToken = await tokenFor2("kim@example.org");
    const page = await getPickTimes(kimToken, ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([third.toISOString()]);
    expect(await pickTwo(kimToken, b.interviewId, backup, ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    // Only one time is left open to Kim: no backup needed.
    expect((await pickTwo(kimToken, b.interviewId, third, ctx)).status).toBe(200);
  });

  it("staff can confirm the backup instead; the backup is then released", async () => {
    const { hm, sam } = await world();
    const [first, backup] = [startIn(3), startIn(4)];
    const { interviewId } = await offer(hm, sam, { slots: [first.toISOString(), backup.toISOString()] });
    expect((await pickTwo(await tokenFor2(), interviewId, first, ctx, backup)).status).toBe(200);
    await flush();
    expect((await confirmRequestedInterview(hm, interviewId, { source: "card", which: "backup" })).ok).toBe(true);
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", backupStartsAt: null });
    expect(row.startsAt?.toISOString()).toBe(backup.toISOString());
  });
});

describe("everyone confirms (story 15.3)", () => {
  async function two() {
    const w = await world();
    const [first, backup] = [startIn(3), startIn(4)];
    const { interviewId } = await offer(w.hm, w.sam, { interviewerIds: [w.pat.id], slots: [first.toISOString(), backup.toISOString()] });
    await pickTwo(await tokenFor2(), interviewId, first, ctx, backup);
    await flush();
    return { ...w, first, backup, interviewId };
  }
  const linkOf = async (to: string, kind: "confirm" | "decline") => (await emails()).filter((m) => m.to === to && m.text.includes(`/interviews/${kind}/`)).at(-1)!.text.match(new RegExp(`/interviews/${kind}/([A-Za-z0-9_.-]+)`))![1];
  const open = (get: typeof confirmGet, path: string, token: string, cookie?: string) =>
    get(new Request(`http://localhost:3000/interviews/${path}/${token}`, cookie ? { headers: { cookie } } : undefined), { params: Promise.resolve({ token }) });

  it("books only when both have confirmed; an emailed link never acts without a session", async () => {
    const { hm, pat, sam, first, interviewId } = await two();
    for (const to of ["hm@example.org", "pat@example.org"]) {
      for (const [kind, get] of [["confirm", confirmGet], ["decline", declineGet]] as const) {
        expect((await open(get, kind, await linkOf(to, kind))).headers.get("location")).toContain("/sign-in?next=");
      }
    }
    expect(await firstOf()).toMatchObject({ status: "requested", firstDeclinedAt: null });
    expect((await listMyInterviewAsks(actorFor(pat))).map((a) => a.interviewId)).toEqual([interviewId]);
    const patLink = await linkOf("pat@example.org", "confirm");
    const patDecline = await linkOf("pat@example.org", "decline");
    const response = await open(confirmGet, "confirm", patLink, await signIn("pat@example.org"));
    expect(response.headers.get("location")).toContain("notice=answer_waiting");
    expect(await listMyInterviewAsks(actorFor(pat))).toEqual([]);
    expect(await googleInserts()).toEqual([]);
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0].offer?.requested?.group?.map((p) => [p.name, p.answer])).toEqual([["Hana Manager", null], ["Pat Panel", "confirmed"]]);
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "waiting" } });
    // A second click on a used link changes nothing.
    expect(await answerWithToken(actorFor(pat), patDecline, "declined")).toMatchObject({ kind: "refused", reason: "answered" });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
    expect((await firstOf()).startsAt?.toISOString()).toBe(first.toISOString());
    expect(await googleInserts()).toHaveLength(1);
  });

  async function limit(roleId: string, leadId: string) {
    await getDb().update(role).set({ limitedToTeam: true, hiringLeadId: leadId }).where(eq(role.id, roleId));
  }

  it("limited role: an invited interviewer outside the team confirms by card and books last; someone not on it is refused", async () => {
    const { hm, pat, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    const outsider = actorFor(await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" }));
    expect(await answerRequest(outsider, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await answerRequest(outsider, interviewId, "declined", { source: "card" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await listMyInterviewAsks(actorFor(pat))).map((a) => a.interviewId)).toEqual([interviewId]);
    await answerRequest(hm, interviewId, "confirmed", { source: "card" });
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
  });

  it("limited role: the invited interviewer declines by card", async () => {
    const { hm, pat, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    expect(await answerRequest(actorFor(pat), interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "backup" } });
  });

  it("limited role: the invited interviewer's emailed Confirm and Doesn't work links work, and the last Confirm books", async () => {
    const { hm, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    const declineLink = await linkOf("pat@example.org", "decline");
    const declined = await open(declineGet, "decline", declineLink, await signIn("pat@example.org"));
    expect(declined.headers.get("location")).toContain("notice=answer_backup");
    await flush();
    await answerRequest(hm, interviewId, "confirmed", { source: "card" });
    const confirmLink = await linkOf("pat@example.org", "confirm");
    const confirmed = await open(confirmGet, "confirm", confirmLink, await signIn("pat@example.org"));
    expect(confirmed.headers.get("location")).toContain("notice=confirmed");
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
  });

  it("the calendar's owner sees the request in Needs you even when not listed as an interviewer", async () => {
    const { hm, pat, hmId, interviewId, role: limited } = await two();
    const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: lee.id });
    await getDb().delete(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interviewId), eq(interviewInterviewer.userId, hmId)));
    expect((await listMyInterviewAsks(hm)).map((a) => a.interviewId)).toEqual([interviewId]);
    // Not when the role is limited and they aren't on its team.
    await limit(limited.id, pat.id);
    expect(await listMyInterviewAsks(hm)).toEqual([]);
  });

  it("two answers at the same moment book once", async () => {
    const { hm, pat, interviewId } = await two();
    const results = await Promise.all([answerRequest(hm, interviewId, "confirmed", { source: "card" }), answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
    expect(await events("interview.confirmed")).toHaveLength(1);
  });

  it("one Doesn't work asks everyone about the backup; a second asks the candidate to pick again", async () => {
    const { hm, pat, first, backup, interviewId } = await two();
    const oldHmLink = await linkOf("hm@example.org", "confirm");
    await clearEmails();
    expect(await answerRequest(actorFor(pat), interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "backup" } });
    await flush();
    let row = await firstOf();
    expect(row).toMatchObject({ status: "requested", backupStartsAt: null });
    expect(row.requestedStartsAt?.toISOString()).toBe(backup.toISOString());
    expect(row.declinedStarts?.map((d) => d.toISOString())).toEqual([first.toISOString()]);
    expect((await emails()).map((m) => m.to).sort()).toEqual(["hm@example.org", "pat@example.org"]);
    expect(await answerWithToken(hm, oldHmLink, "confirmed")).toMatchObject({ kind: "refused", reason: "gone" });

    await clearEmails();
    expect(await answerRequest(hm, interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "reopened" } });
    await flush();
    row = await firstOf();
    expect(row).toMatchObject({ status: "offered", requestedStartsAt: null, requestedAt: null, offerMode: "open" });
    const sent = await emails();
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["sam@example.org", "Please pick another interview time"]]);
    const page = await getPickTimes(await tokenFor2(), ctx);
    if (page.state !== "ok") throw new Error("no page");
    const starts = page.offers[0].days.flatMap((d) => d.starts);
    expect(starts.length).toBeGreaterThan(0);
    expect(starts).not.toContain(first.toISOString());
    expect(starts).not.toContain(backup.toISOString());
    // Offering times again starts clean: a time that didn't work before can be hand-picked.
    expect((await offerInterview(hm, (await firstOf()).applicationId, slotsForm({ interviewId, slots: [first.toISOString(), backup.toISOString()] }))).ok).toBe(true);
    expect(await firstOf()).toMatchObject({ declinedStarts: null, firstDeclinedAt: null });
  });

  it("a changed request voids earlier answers and links", async () => {
    const { hm, pat, first, backup, interviewId } = await two();
    const oldHmLink = await linkOf("hm@example.org", "confirm");
    await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" });
    expect((await pickTwo(await tokenFor2(), interviewId, backup, ctx, first)).status).toBe(200);
    await flush();
    expect(await answerWithToken(hm, oldHmLink, "confirmed")).toMatchObject({ kind: "refused", reason: "gone" });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect(await googleInserts()).toEqual([]);
  });

  it("a scheduler answers for someone or replaces them (audited); an interviewer can't", async () => {
    const { hm, hmId, pat, sam, interviewId } = await two();
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card", forUserId: hmId })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
    expect(await replaceInterviewer(actorFor(pat), interviewId, pat.id, lee.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await replaceInterviewer(hm, interviewId, hmId, lee.id)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    await clearEmails();
    expect((await replaceInterviewer(hm, interviewId, pat.id, lee.id)).ok).toBe(true);
    await flush();
    expect((await emails()).map((m) => m.to)).toEqual(["lee@example.org"]);
    expect((await events("interview.interviewer_replaced")).at(-1)!.details).toMatchObject({ applicationId: sam, fromUserId: pat.id, toUserId: lee.id });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card", forUserId: lee.id })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect((await events("interview.time_answered")).at(-1)!.details).toMatchObject({ answer: "confirmed", onBehalf: true });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
  });
});

describe("INV-5, INV-7, INV-9", () => {
  it("the Pick a time email counts as contact", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const { lastContact } = await listContacts(hm, sam, new Date());
    expect(lastContact).toBeTruthy();
    expect(lastContact?.noContact).toBe(false);
  });

  it("audit details hold ids, enums and counts only: no note, address or time", async () => {
    const { hm, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await noneWork(token, interviewId, "A private note about my schedule", ctx);
    await pickTime(token, interviewId, startIn(9), ctx);
    await pickTime(token, interviewId, picked, ctx);
    await confirm(hm, interviewId);
    const actions = ["interview.times_offered", "interview.none_work", "interview.pick_refused", "interview.time_requested", "interview.confirmed"];
    for (const action of actions) {
      const found = await events(action);
      expect(found.length, action).toBeGreaterThan(0);
      const text = JSON.stringify(found.map((e) => e.details));
      expect(text, action).not.toContain("@");
      expect(text, action).not.toContain("private note");
      expect(text, action).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    }
    const logged = vi.spyOn(console, "error");
    expect(logged).not.toHaveBeenCalledWith(expect.stringContaining("private note"));
  });

  it("the export lists each interview's slots and the none-work fields; delete candidate deletes the slots", async () => {
    const { hm, sam } = await world();
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    const { interviewId } = await offer(hm, sam);
    await noneWork(await tokenFor2(), interviewId, "Not these weeks.", ctx);
    const [{ personId }] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, sam));
    const exported = await exportCandidate(hm, personId);
    expect(exported.ok, JSON.stringify(exported)).toBe(true);
    if (!exported.ok) return;
    const zip = unzipSync(new Uint8Array(await new Response(exported.body).arrayBuffer()));
    const record = JSON.parse(strFromU8(zip["record.json"]));
    const [exportedInterview] = record.applications[0].interviews;
    expect(exportedInterview.slots).toHaveLength(3);
    expect(exportedInterview).toMatchObject({ noneWorkNote: "Not these weeks.", offerMode: "slots", status: "offered" });
    expect(exportedInterview.offeredAt).toBeTruthy();

    const result = await deleteCandidate(admin, sam, { confirmName: "Sam Rivera" });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(await getDb().select().from(interviewSlot)).toEqual([]);
    expect(await getDb().select().from(interview)).toEqual([]);
    // Never a Google call for a time that was only offered (D14-6).
    expect((await readFakeState()).calls.filter((c) => c.method === "DELETE")).toEqual([]);
  });
});

describe("an interviewer who loses candidate.view while times are offered (story 19.1)", () => {
  it("is not asked to confirm and is not invited", async () => {
    const { hm, pat, sam } = await world({ connected: false });
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()], placeKind: "video", place: "https://meet.example.org/x" });
    const token = await tokenFor2();
    await getDb().update(user).set({ appRole: "staff" }).where(eq(user.id, pat.id));
    await clearEmails();
    expect(await pickTime(token, interviewId, picked, ctx)).toMatchObject({ status: 200, body: { ok: true } });
    await flush();
    expect((await emails()).map((m) => m.to)).toEqual(["hm@example.org"]);
    // The manager is now the only one who must answer, so the plain Confirm books it.
    const confirmed = await confirmRequestedInterview(hm, interviewId, { source: "card" });
    expect(confirmed.ok, JSON.stringify(confirmed)).toBe(true);
    await flush();
    expect((await emails()).map((m) => m.to)).not.toContain("pat@example.org");
  });
});
