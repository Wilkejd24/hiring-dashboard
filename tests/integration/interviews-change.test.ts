import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { bookInterview, cancelInterview, changeInterview, listInterviews } from "@/data/access/interviews";
import { listContacts } from "@/data/access/messages";
import { message } from "@/data/comms/schema";
import { user } from "@/data/core/schema";
import { application, calendarConnection, interview, interviewInterviewer } from "@/data/hiring/schema";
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
 * Epic 14, story 14.3: change and cancel an interview (Google and `.ics`), Reconnect needed, the outcome rules. The Google fake is the file-backed one the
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

/** Books and flushes; returns the interview row. Clears the captured emails and the fake's call log after. */
async function booked(w: Awaited<ReturnType<typeof world>>, over: Record<string, unknown> = {}) {
  const result = await bookInterview(w.hm, w.sam, form(over));
  expect(result.ok, JSON.stringify(result)).toBe(true);
  await flush();
  const row = await firstInterview();
  await clearEmails();
  const state = await readFakeState();
  state.calls = [];
  await writeFakeState(state);
  return row;
}

const changeForm = (row: { title: string; lengthMinutes: number; placeKind: string; place: string | null; note: string | null; startsAt: Date | null }, interviewerIds: string[], over: Record<string, unknown> = {}) => ({
  title: row.title,
  startsAt: row.startsAt!.toISOString(),
  lengthMinutes: row.lengthMinutes,
  placeKind: row.placeKind,
  place: row.place ?? "",
  note: row.note ?? "",
  interviewerIds,
  notify: false,
  ...over,
});

const hourLater = (row: { startsAt: Date | null }) => new Date(row.startsAt!.getTime() + 3_600_000).toISOString();
const patchCall = async () => (await readFakeState()).calls.find((c) => c.method === "PATCH");

describe("change, Google path (E14-REQ-20)", () => {
  it("moves the event with sendUpdates=all and emails the candidate \"has moved\" with a Was: line", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    const result = await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { startsAt: hourLater(row) }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const patch = (await patchCall())!;
    expect(patch.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    expect(patch.path).toContain(row.googleEventId!);
    const body = patch.body as { start: string; end: string; attendees: { email: string }[] };
    expect(body.start).toBe(hourLater(row));
    expect(body.end).toBe(new Date(row.startsAt!.getTime() + 2 * 3_600_000).toISOString());
    expect(body.attendees.map((a) => a.email).sort()).toEqual(["pat@example.org", "sam@example.org"]);
    const after = await firstInterview();
    expect(after.startsAt!.toISOString()).toBe(hourLater(row));
    expect(after.sequence).toBe(1);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview has moved" });
    expect(sent[0].text).toMatch(/\nWas: .+\n/);
    expect(sent[0].attachments).toBeUndefined();
    // INV-5: a Sent `interview` message counts as contact.
    expect((await listContacts(w.hm, w.sam, new Date())).lastContact?.noContact).toBe(false);
  });

  it("removing an interviewer sends the full attendee list without them; the app emails them nothing", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id] });
    const result = await changeInterview(w.hm, row.id, changeForm(row, [w.lee.id]));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const body = (await patchCall())!.body as { attendees: { email: string }[] };
    expect(body.attendees.map((a) => a.email).sort()).toEqual(["lee@example.org", "sam@example.org"]);
    const people = await getDb().select().from(interviewInterviewer);
    expect(people.map((p) => p.userId).sort()).toEqual([w.lee.id, row.calendarOwnerId!].sort());
    const sent = await emails();
    expect(sent.map((s) => s.to)).toEqual(["sam@example.org"]);
    expect(sent[0].subject).toBe("Your interview details changed");
  });

  it("In person to Meet asks for a Meet link and stores it; Meet to phone clears it", async () => {
    const w = await world();
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall" });
    expect(row.meetUrl).toBeNull();
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { placeKind: "meet", place: "" }))).ok).toBe(true);
    const body = (await patchCall())!.body as { conferenceData: { createRequest: { requestId: string } } };
    expect(body.conferenceData.createRequest.requestId).toMatch(/^[0-9a-f]{32}-1$/);
    const withMeet = await firstInterview();
    expect(withMeet.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(withMeet.place).toBeNull();
    expect((await changeInterview(w.hm, row.id, changeForm(withMeet, [], { placeKind: "phone", place: "(630) 555-0100" }))).ok).toBe(true);
    const cleared = await firstInterview();
    expect(cleared.meetUrl).toBeNull();
    const calls = (await readFakeState()).calls.filter((c) => c.method === "PATCH");
    expect((calls[1].body as { conferenceData: unknown }).conferenceData).toBeNull();
  });

  it("a quiet title change: saved, no email, sendUpdates=none; a loud note change tells everyone", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { title: "Short call" }))).ok).toBe(true);
    await flush();
    expect((await patchCall())!.query.sendUpdates).toBe("none");
    expect(await emails()).toHaveLength(0);
    expect((await firstInterview()).title).toBe("Short call");

    const next = await firstInterview();
    expect((await changeInterview(w.hm, row.id, changeForm(next, [w.pat.id], { note: "Park in the back lot.", notify: true }))).ok).toBe(true);
    await flush();
    const calls = (await readFakeState()).calls.filter((c) => c.method === "PATCH");
    expect(calls[1].query.sendUpdates).toBe("all");
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Your interview details changed");
    expect(sent[0].text).toContain("Park in the back lot.");
  });

  it("Google failing saves nothing and says it didn't respond; an expired grant says reconnect", async () => {
    const w = await world();
    const bad = await addUser({ email: "gcal-fail@example.org", name: "Fail Panel", appRole: "interviewer" });
    const row = await booked(w);
    const failed = await changeInterview(w.hm, row.id, changeForm(row, [bad.id], { startsAt: hourLater(row) }));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe("google_unavailable");
    const after = await firstInterview();
    expect(after.startsAt!.toISOString()).toBe(row.startsAt!.toISOString());
    expect(after.sequence).toBe(0);
    expect((await getDb().select().from(interviewInterviewer))).toHaveLength(1);
    await flush();
    expect(await emails()).toHaveLength(0);

    const state = await readFakeState();
    state.revoked = true;
    await writeFakeState(state);
    const revoked = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) expect(revoked.error.code).toBe("google_reconnect");
    expect((await firstInterview()).startsAt!.toISOString()).toBe(row.startsAt!.toISOString());
  });

  it("audits ids, field names and counts only", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row), note: "Secret note text" }))).ok).toBe(true);
    const [event] = await events("interview.changed");
    expect(event.details).toMatchObject({ via: "google", changed: ["time", "interviewers", "note"], added: 0, removed: 1, emailed: true });
    expect(JSON.stringify(event.details)).not.toMatch(/@|Secret|Sam|Hana/);
  });
});

describe("change, `.ics` path (E14-REQ-20)", () => {
  it("a move raises SEQUENCE to 1; the candidate and each staff interviewer get a REQUEST with the same UID", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { startsAt: hourLater(row) }))).ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(1);
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      const [file] = mail.attachments!;
      expect(file.contentType).toBe("text/calendar; method=REQUEST; charset=UTF-8");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content).toContain("SEQUENCE:1");
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
    }
    expect(sent.find((s) => s.to === "sam@example.org")!.subject).toBe("Your interview has moved");
  });

  it("removing an interviewer sends them METHOD:CANCEL with the same UID and the raised SEQUENCE; the new one is added with the booked email", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.lee.id]))).ok).toBe(true);
    await flush();
    const sent = await emails();
    const removed = sent.find((s) => s.to === "pat@example.org")!;
    expect(removed.attachments![0].content).toContain("METHOD:CANCEL");
    expect(removed.attachments![0].content).toContain(`UID:${row.icalUid}`);
    expect(removed.attachments![0].content).toContain("SEQUENCE:1");
    const added = sent.find((s) => s.to === "lee@example.org")!;
    expect(added.attachments![0].content).toContain("METHOD:REQUEST");
    expect(added.subject).toBe("Interview: Sam Rivera for Organist");
    // Only the people whose calendars change are emailed, and the candidate hears the interviewers changed.
    expect(sent.map((s) => s.to).sort()).toEqual(["lee@example.org", "pat@example.org", "sam@example.org"]);
  });

  it("a quiet change leaves SEQUENCE alone and emails nobody; Meet is refused", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { note: "A quiet edit" }))).ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(0);
    expect(await emails()).toHaveLength(0);
    const meet = await changeInterview(w.hm, row.id, changeForm(row, [], { placeKind: "meet", place: "" }));
    expect(meet.ok).toBe(false);
  });

  it("two changes at once raise SEQUENCE to 1 then 2, never 1 twice", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", mode: "ics" });
    const a = new Date(row.startsAt!.getTime() + 3_600_000).toISOString();
    const b = new Date(row.startsAt!.getTime() + 7_200_000).toISOString();
    const [one, two] = await Promise.all([
      changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: a })),
      changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: b })),
    ]);
    expect(one.ok && two.ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(2);
    const sequences = (await emails()).filter((e) => e.to === "sam@example.org").map((e) => /SEQUENCE:(\d+)/.exec(e.attachments![0].content)![1]).sort();
    expect(sequences).toEqual(["1", "2"]);
  });
});

describe("who and when (E14-REQ-20, 22, 24)", () => {
  it("only users who can send messages get actions; an interviewer is refused and it is recorded", async () => {
    const w = await world();
    const row = await booked(w);
    expect((await listInterviews(w.hm, w.sam, new Date())).canManage).toBe(true);
    expect((await listInterviews(w.chad, w.sam, new Date())).canManage).toBe(false);
    const refused = await changeInterview(w.chad, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe("forbidden");
    expect((await cancelInterview(w.chad, row.id, "")).ok).toBe(false);
    expect((await firstInterview()).status).toBe("scheduled");
  });

  it("Reconnect needed: Change and Cancel are refused on a Google interview and the card says so; an `.ics` interview still changes", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(calendarConnection).set({ status: "reconnect_needed", reconnectNeededAt: new Date() });
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    const cancel = await cancelInterview(w.hm, row.id, "");
    for (const r of [change, cancel]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("google_reconnect");
    }
    expect((await firstInterview()).status).toBe("scheduled");
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.reconnectNeeded).toBe(true);
    const ics = await bookInterview(w.hm, w.sam, form({ mode: "ics", placeKind: "in_person", place: "Hall", startsAt: startIn(6) }));
    expect(ics.ok, JSON.stringify(ics)).toBe(true);
    const [icsRow] = (await getDb().select().from(interview)).filter((r) => r.via === "ics");
    expect((await changeInterview(w.hm, icsRow.id, changeForm(icsRow, [], { note: "ok" }))).ok).toBe(true);
  });

  it("a disconnected calendar: Change is refused, Cancel works in the app only and says to delete the event in Google", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().delete(calendarConnection);
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(change.ok).toBe(false);
    if (!change.ok) expect(change.error.code).toBe("google_disconnected");
    const cancel = await cancelInterview(w.hm, row.id, "Sorry about this.");
    expect(cancel.ok, JSON.stringify(cancel)).toBe(true);
    if (cancel.ok) expect(cancel.data).toMatchObject({ googleAlsoNeeded: true, googleDeleted: false, emailed: true });
    await flush();
    expect((await readFakeState()).calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].attachments).toBeUndefined();
    expect((await firstInterview()).status).toBe("cancelled");
  });

  it("an outcome on the application never cancels the interview; Change is closed but Cancel works", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "other", decidedAt: new Date() });
    expect((await firstInterview()).status).toBe("scheduled");
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.hasOutcome).toBe(true);
    expect(view.items[0]).toMatchObject({ status: "scheduled", started: false });
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(change.ok).toBe(false);
    if (!change.ok) expect(change.error.code).toBe("closed");
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
  });

  it("an interview that has ended can't be changed or cancelled", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(interview).set({ startsAt: new Date(Date.now() - 2 * 3_600_000) });
    const gone = await changeInterview(w.hm, row.id, changeForm({ ...row, startsAt: new Date(Date.now() - 2 * 3_600_000) }, []));
    expect(gone.ok).toBe(false);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(false);
  });
});

describe("cancel (E14-REQ-21)", () => {
  it("Google: DELETE with sendUpdates=all; Cancelled with who, when and the note; the candidate's email has the date and the note", async () => {
    const w = await world();
    const row = await booked(w);
    const result = await cancelInterview(w.hm, row.id, "We found another time to talk.");
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const del = (await readFakeState()).calls.find((c) => c.method === "DELETE")!;
    expect(del.query).toEqual({ sendUpdates: "all" });
    expect(del.path).toContain(row.googleEventId!);
    const after = await firstInterview();
    expect(after).toMatchObject({ status: "cancelled", cancelledBy: w.hmId, cancelNote: "We found another time to talk." });
    expect(after.cancelledAt).toBeTruthy();
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toMatch(/^Your interview on .+ is cancelled$/);
    expect(sent[0].text).toContain("We found another time to talk.");
    expect(sent[0].attachments).toBeUndefined();
    const [event] = await events("interview.cancelled");
    expect(event.details).toMatchObject({ via: "google", emailed: true, googleDeleted: true });
    expect(JSON.stringify(event.details)).not.toMatch(/@|another time/);
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.items[0].status).toBe("cancelled");
  });

  it("an event already deleted in Google (404) still cancels", async () => {
    const w = await world();
    const row = await booked(w);
    const state = await readFakeState();
    delete state.events[row.googleEventId!];
    await writeFakeState(state);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    expect((await firstInterview()).status).toBe("cancelled");
  });

  it("a note over 1,000 characters is refused and nothing changes", async () => {
    const w = await world();
    const row = await booked(w);
    const result = await cancelInterview(w.hm, row.id, "x".repeat(1001));
    expect(result.ok).toBe(false);
    expect((await firstInterview()).status).toBe("scheduled");
  });

  it("`.ics`: everyone gets METHOD:CANCEL with STATUS:CANCELLED, the raised SEQUENCE and one ATTENDEE", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await cancelInterview(w.hm, row.id, "Our needs changed.")).ok).toBe(true);
    await flush();
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      const file = mail.attachments![0];
      expect(file.contentType).toBe("text/calendar; method=CANCEL; charset=UTF-8");
      expect(file.content).toContain("METHOD:CANCEL");
      expect(file.content).toContain("STATUS:CANCELLED");
      expect(file.content).toContain("SEQUENCE:1");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
    }
    expect(sent.find((s) => s.to === "sam@example.org")!.text).toContain("Our needs changed.");
  });
});

describe("an interviewer who has since lost candidate.view (story 19.1)", () => {
  const demote = (id: string) => getDb().update(user).set({ appRole: "staff" }).where(eq(user.id, id));

  it("booked by .ics: a change and a cancel email the others, not them", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id], mode: "email", placeKind: "video", place: "https://meet.example.org/x" });
    await demote(w.pat.id);
    const moved = await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id, w.lee.id], { startsAt: startIn(4), notify: true }));
    expect(moved.ok, JSON.stringify(moved)).toBe(true);
    await flush();
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    await flush();
    const to = (await emails()).map((m) => m.to);
    expect(to).toContain("lee@example.org");
    expect(to).not.toContain("pat@example.org");
    // They stay on it: only the email stops.
    expect((await getDb().select().from(interviewInterviewer)).map((r) => r.userId)).toContain(w.pat.id);
  });

  it("on Google: they are taken off the event without an email before it is cancelled", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id] });
    await demote(w.pat.id);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    await flush();
    const writes = (await readFakeState()).calls.filter((c) => c.method === "PATCH" || c.method === "DELETE");
    expect(writes.map((c) => [c.method, c.query.sendUpdates])).toEqual([["PATCH", "none"], ["DELETE", "all"]]);
    expect(JSON.stringify(writes[0])).not.toContain("pat@example.org");
    expect(JSON.stringify(writes[0])).toContain("lee@example.org");
  });
});
