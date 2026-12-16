import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/src/access";
import { listNeedsYou } from "@/src/access/needs-you";
import { cancelOffer, copySchedulingLink, offerInterview } from "@/src/access/interview-offers";
import { getPickTimes, noneWork, pickTime } from "@/src/access/interview-pick";
import { listInterviews } from "@/src/access/interviews";
import { dismissInterviewAlert, listInterviewAlerts } from "@/src/access/interview-alerts";
import { listContacts } from "@/src/access/messages";
import { exportCandidate } from "@/src/access/exports";
import { deleteCandidate } from "@/src/access/candidates";
import { message } from "@/src/comms/schema";
import { application, calendarConnection, interview, interviewInterviewer, interviewSlot } from "@/src/hiring/schema";
import { pickableDays } from "@/src/hiring/interview-offers";
import { defaultSchedulingSettings } from "@/src/hiring/scheduling-settings";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { getDb } from "@/src/platform/db";
import { GOOGLE_SCOPES, connectionAad, freshFakeState, readFakeState, setMeetPollMsForTests, setRetryDelaysForTests, writeFakeState } from "@/src/platform/google-calendar";
import { seal } from "@/src/platform/secret-box";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } from "./helpers";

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
    expect((await events("interview.times_offered"))[0].details).toEqual({ applicationId: sam, offerMode: "slots", slotCount: 3 });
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
    const noEmail = await addCandidateOk(hm, r.id, { name: "Dana NoEmail", phone: "555-0101" });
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

describe("the pick (E14-REQ-43)", () => {
  it("connected: books on Google with sendUpdates=all and Meet; the candidate gets Your interview is booked; the interview is Scheduled", async () => {
    const { hm, pat, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 200, body: { ok: true, via: "google" } });
    await flush();
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "scheduled", via: "google", placeKind: "meet" });
    expect(row.startsAt?.toISOString()).toBe(picked.toISOString());
    expect(row.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(row.googleEventId).toMatch(/^[0-9a-f]{32}$/);
    expect(row.calendarOwnerId).toBeTruthy();
    expect(row.fallbackAt).toBeNull();
    const insert = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    expect((insert.body as { attendees: { email: string }[] }).attendees.map((a) => a.email).sort()).toEqual(["pat@example.org", "sam@example.org"]);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview is booked", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].text).toContain(`You'll also get a calendar invite from ${OWNER_GOOGLE}.`);
    const [event] = await events("interview.time_picked");
    expect(event).toMatchObject({ outcome: "allowed", recordType: "application", recordId: sam });
    expect(event.details).toMatchObject({ interviewId, via: "google", offerMode: "slots", fallback: false, applicationId: sam, actor: "applicant" });
    // The card now shows the interview as Scheduled.
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0]).toMatchObject({ status: "scheduled", offer: null });
  });

  it("not connected: books by .ics; the candidate and the staff interviewer each get a REQUEST with one ATTENDEE; no fallback flag", async () => {
    const { hm, pat, sam } = await world({ connected: false });
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 200, body: { ok: true, via: "ics" } });
    await flush();
    const [row] = await getDb().select().from(interview);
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
    expect((await events("interview.invites_sent"))[0].details).toMatchObject({ sent: 2, failed: 0 });
  });

  it("Google fails at the pick (503): booked by .ics, fallback_at set, the card says so", async () => {
    const { hm, sam } = await world({ candidateEmail: "gcal-fail-sam@example.org" });
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = await pickTime(await tokenFor2("gcal-fail-sam@example.org"), interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 200, body: { ok: true, via: "ics" } });
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "scheduled", via: "ics", googleEventId: null });
    expect(row.fallbackAt).toBeInstanceOf(Date);
    expect(row.fallbackDismissedAt).toBeNull();
    expect((await listInterviews(hm, sam, new Date())).items[0].fallbackAt).toBeInstanceOf(Date);
    expect((await events("interview.time_picked"))[0].details).toMatchObject({ via: "ics", fallback: true });
    // Needs you lists "Booked by email invite" until dismissed.
    const alerts = await listInterviewAlerts(hm);
    expect(alerts.changes).toMatchObject([{ interviewId, change: "email_fallback", name: "Sam Rivera" }]);
    expect(await dismissInterviewAlert(hm, interviewId)).toMatchObject({ ok: true });
    expect((await listInterviewAlerts(hm)).changes).toEqual([]);
    expect((await listInterviews(hm, sam, new Date())).items[0].fallbackAt).toBeNull();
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
    expect((await getDb().select().from(interview))[0]).toMatchObject({ status: "offered", startsAt: null });
    expect((await readFakeState()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"))).toEqual([]);
    const [refused] = await events("interview.pick_refused");
    expect(refused).toMatchObject({ outcome: "refused", recordId: sam });
    expect(refused.details).toMatchObject({ rule: "taken", interviewId });
    expect(JSON.stringify(refused.details)).not.toContain(picked.toISOString());
  });

  it("a time that isn't one of the offered ones, a passed time and an interview no longer offered are refused", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), startIn(4).toISOString()] });
    const token = await tokenFor2();
    expect(await pickTime(token, interviewId, startIn(6), ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect(await pickTime(token, interviewId, new Date(Date.now() - 3600_000), ctx)).toMatchObject({ status: 409, body: { error: { code: "passed" } } });
    expect((await pickTime(token, interviewId, a, ctx)).status).toBe(200);
    expect(await pickTime(token, interviewId, a, ctx)).toMatchObject({ status: 409, body: { error: { code: "not_offered" } } });
    expect((await events("interview.pick_refused")).map((e) => (e.details as { rule: string }).rule)).toEqual(["taken", "passed", "not_offered"]);
  });

  it("Any of my open times: only a free start inside the working hours can be picked", async () => {
    const { hm, sam } = await world();
    await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 14 }));
    await flush();
    const { id } = (await getDb().select().from(interview))[0];
    const token = await tokenFor2();
    const page = await getPickTimes(token, ctx);
    if (page.state !== "ok") throw new Error("no page");
    const start = new Date(page.offers[0].days[0].starts[0]);
    // 03:00 Central is outside the working hours.
    expect(await pickTime(token, id, new Date(start.getTime() - 9 * 3600_000), ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect((await pickTime(token, id, start, ctx)).status).toBe(200);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ status: "scheduled", offerMode: "open" });
  });

  it("two candidates of one hiring manager pick the same time at once: exactly one is booked, the other is told 'taken'", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const picked = startIn(4);
    const slots = [startIn(3).toISOString(), picked.toISOString()];
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    const [answerA, answerB] = await Promise.all([pickTime(await tokenFor2(), a.interviewId, picked, ctx), pickTime(await tokenFor2("kim@example.org"), b.interviewId, picked, ctx)]);
    expect([answerA.status, answerB.status].sort()).toEqual([200, 409]);
    const rows = await getDb().select().from(interview);
    expect(rows.filter((r) => r.status === "scheduled")).toHaveLength(1);
    expect(rows.filter((r) => r.status === "offered")).toHaveLength(1);
    await flush();
    const withFile = (await emails()).filter((m) => m.attachments?.length);
    expect(withFile.map((m) => m.to).sort()).toEqual(["hm@example.org", rows.find((r) => r.status === "scheduled")!.applicationId === sam ? "sam@example.org" : "kim@example.org"].sort());
  });

  it("the same candidate picking twice at once saves one booking", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const b = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), b.toISOString()] });
    const token = await tokenFor2();
    const answers = await Promise.all([pickTime(token, interviewId, a, ctx), pickTime(token, interviewId, b, ctx)]);
    expect(answers.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await getDb().select().from(interview)).filter((r) => r.status === "scheduled")).toHaveLength(1);
    expect((await readFakeState()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"))).toHaveLength(1);
  });

  it("another application's interview is a 404 and nothing is saved (INV-8)", async () => {
    const { hm, sam, kim } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await offer(hm, kim, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const kimToken = await tokenFor2("kim@example.org");
    expect(await pickTime(kimToken, interviewId, picked, ctx)).toMatchObject({ status: 404 });
    expect(await noneWork(kimToken, interviewId, "x", ctx)).toMatchObject({ status: 404 });
    expect((await getDb().select().from(interview)).filter((r) => r.status === "scheduled")).toEqual([]);
    expect(await pickTime("not-a-real-token", interviewId, picked, ctx)).toMatchObject({ status: 403 });
  });

  it("an event made on Google is taken back when the save then fails", async () => {
    const { hm, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await ownerDb().execute(sql`create or replace function interview_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`);
    await ownerDb().execute(sql`create trigger interview_boom before update on interview for each row execute function interview_boom()`);
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(pickTime(await tokenFor2(), interviewId, picked, ctx)).rejects.toBeTruthy();
    } finally {
      await ownerDb().execute(sql`drop trigger if exists interview_boom on interview`);
      await ownerDb().execute(sql`drop function if exists interview_boom()`);
    }
    const state = await readFakeState();
    expect(state.calls.find((c) => c.method === "DELETE")?.query).toEqual({ sendUpdates: "none" });
    expect(state.events).toEqual({});
    expect((await getDb().select().from(interview))[0].status).toBe("offered");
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
    const screen = await listNeedsYou(hm, now);
    return screen.groups.flatMap((g) => g.rows.flatMap((r) => r.reasons.map((x) => `${r.applicationId}:${x.key}`)));
  }

  it("Time not picked: offered Friday 09:00 Central is not flagged the next Tuesday morning, flagged Wednesday", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const friday = new Date("2027-01-08T15:00:00Z");
    await getDb().update(interview).set({ offeredAt: friday });
    expect(await flagsAt(hm, new Date("2027-01-12T15:00:00Z"))).not.toContain(`${sam}:time_not_picked`);
    expect(await flagsAt(hm, new Date("2027-01-13T15:00:00Z"))).toContain(`${sam}:time_not_picked`);
    const screen = await listNeedsYou(hm, new Date("2027-01-13T15:00:00Z"));
    expect(screen.groups[0].rows.find((r) => r.applicationId === sam)!.reasons.find((r) => r.key === "time_not_picked")).toMatchObject({ label: "Time not picked", action: "profile" });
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
    const screen = await listNeedsYou(hm, new Date("2027-02-01T15:00:00Z"));
    expect(screen.groups[0].rows.find((r) => r.applicationId === sam)!.reasons.find((r) => r.key === "times_dont_work")).toMatchObject({ label: "Times don't work", action: "profile" });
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
    const actions = ["interview.times_offered", "interview.none_work", "interview.pick_refused", "interview.time_picked"];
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
