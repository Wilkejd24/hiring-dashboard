import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { bookInterview, deleteGoogleEventsAfterCommit, listInterviews, loadScheduleData } from "@/data/access/interviews";
import { deleteCandidate } from "@/data/access/candidates";
import { listContacts, listMessages } from "@/data/access/messages";
import { runDailyPurge } from "@/data/access/purge";
import { message } from "@/data/comms/schema";
import { eventIdOf } from "@/data/hiring/interviews";
import { INTERVIEW_LENGTHS, INTERVIEW_TYPES } from "@/data/hiring/scheduling-settings";
import { application, calendarConnection, interview, interviewInterviewer, role, schedulingSettings } from "@/data/hiring/schema";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";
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
 * Epic 14, story 14.2: booking an interview, the `.ics` fallback, the Interviews
 * card, the export and the purge. The Google fake is the file-backed one the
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

describe("book, Google path (E14-REQ-14)", () => {
  it("creates the event with sendUpdates=all, the interview id as event id, the right attendees and no applicant data beyond the plan", async () => {
    const { hm, pat, sam } = await world();
    const result = await bookInterview(hm, sam, form({ interviewerIds: [pat.id] }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    await flush();

    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "scheduled", via: "google", placeKind: "meet", lengthMinutes: 60, sequence: 0, title: "Phone screen" });
    expect(row.googleEventId).toBe(eventIdOf(row.id));
    expect(row.googleEventId).toMatch(/^[0-9a-f]{32}$/);
    expect(row.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(row.icalUid).toBe(`${row.googleEventId}@google.com`);
    expect(row.calendarOwnerId).toBeTruthy();
    const people = await getDb().select().from(interviewInterviewer);
    expect(people.map((p) => p.userId).sort()).toEqual([pat.id, row.calendarOwnerId!].sort());

    const insert = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    const body = insert.body as { id: string; summary: string; description: string; attendees: { email: string }[]; conferenceData: { createRequest: { requestId: string; conferenceSolutionKey: { type: string } } } };
    expect(body.id).toBe(row.googleEventId);
    expect(body.summary).toBe("Phone screen: Sam Rivera (Organist)");
    // The candidate and the staff interviewer; the calendar owner is the organizer.
    expect(body.attendees.map((a) => a.email).sort()).toEqual(["pat@example.org", "sam@example.org"]);
    expect(body.conferenceData.createRequest).toMatchObject({ requestId: row.googleEventId, conferenceSolutionKey: { type: "hangoutsMeet" } });
    // INV-1: the role, the note and the /my link (no token); no document, writeup or other applicant data.
    expect(body.description).toContain("Role: Organist");
    expect(body.description).toContain("Bring a sample set list.");
    expect(body.description).toContain("http://localhost:3000/my");
    expect(body.description).not.toContain("/my/open/");
    expect(body.description).not.toContain("@");
  });

  it("E14-REQ-14 email: one `interview` message, no attachment, names the owner's Google email, replies to the scheduler; no staff email goes out", async () => {
    const { hm, pat, sam } = await world();
    expect((await bookInterview(hm, sam, form({ interviewerIds: [pat.id] }))).ok).toBe(true);
    await flush();
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview is booked", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].text).toContain(`You'll also get a calendar invite from ${OWNER_GOOGLE}.`);
    expect(sent[0].text).toContain("Hana Manager, Pat Panel");
    expect(sent[0].text).toContain("Bring a sample set list.");
    expect(sent[0].text).toContain("https://meet.google.com/");
    expect(sent[0].text).toContain("(60 minutes)");
    expect(sent[0].text).not.toContain("pat@example.org");
    const [m] = await getDb().select().from(message);
    expect(m).toMatchObject({ kind: "interview", status: "sent", toEmail: "sam@example.org", replyTo: "hm@example.org" });
  });

  it("Meet pending twice: saved with the Meet URL after at most 3 reads", async () => {
    const { hm, sam } = await world();
    await writeFakeState({ ...freshFakeState(), meetPendingReads: 2 });
    expect((await bookInterview(hm, sam, form())).ok).toBe(true);
    const gets = (await readFakeState()).calls.filter((c) => c.method === "GET" && c.path.includes("/events/"));
    expect(gets.length).toBeGreaterThan(0);
    expect(gets.length).toBeLessThanOrEqual(3);
    expect((await getDb().select().from(interview))[0].meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
  });

  it("Meet slow: still pending after the wait, saved without a Meet URL; the card says the link is coming", async () => {
    const { hm, sam } = await world();
    await writeFakeState({ ...freshFakeState(), meetNeverReady: true });
    const result = await bookInterview(hm, sam, form());
    expect(result).toMatchObject({ ok: true, data: { meetPending: true } });
    expect((await getDb().select().from(interview))[0].meetUrl).toBeNull();
    await flush();
    expect((await emails())[0].text).toContain("the link is in your calendar invite");
  });

  it("E14-REQ-15: Google failing leaves nothing saved and nothing sent; a second try by `.ics` books via ics", async () => {
    const { hm, sam } = await world({ candidateEmail: "gcal-fail-sam@example.org" });
    const failed = await bookInterview(hm, sam, form());
    expect(failed).toMatchObject({ ok: false, error: { code: "google_unavailable", message: "Google Calendar didn't respond." } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
    expect(tasks).toHaveLength(0);

    const placed = await bookInterview(hm, sam, form({ mode: "ics", placeKind: "in_person", place: "Fellowship hall" }));
    expect(placed.ok, JSON.stringify(placed)).toBe(true);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ via: "ics", googleEventId: null });
  });

  it("E14-REQ-15: an expired grant says the calendar needs reconnecting", async () => {
    const { hm, sam } = await world();
    await writeFakeState({ ...freshFakeState(), revoked: true });
    const result = await bookInterview(hm, sam, form());
    expect(result).toMatchObject({ ok: false, error: { code: "google_reconnect" } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });

  it("a time that is busy now is refused with `busy` unless the person books anyway", async () => {
    const { hm, sam } = await world();
    const startsAt = startIn(3);
    const end = new Date(new Date(startsAt).getTime() + 3600_000).toISOString();
    await writeFakeState({ ...freshFakeState(), busy: [{ start: startsAt, end }] });
    expect(await bookInterview(hm, sam, form({ startsAt }))).toMatchObject({ ok: false, error: { code: "busy", message: "You're busy then." } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect((await bookInterview(hm, sam, form({ startsAt, force: true }))).ok).toBe(true);
  });

  it("E14-REQ-14 save fails after the insert: the event is deleted with sendUpdates=none", async () => {
    const { hm, sam } = await world();
    await ownerDb().execute(sql`create or replace function interview_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`);
    await ownerDb().execute(sql`create trigger interview_boom before insert on interview for each row execute function interview_boom()`);
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(bookInterview(hm, sam, form())).rejects.toBeTruthy();
    } finally {
      await ownerDb().execute(sql`drop trigger if exists interview_boom on interview`);
      await ownerDb().execute(sql`drop function if exists interview_boom()`);
    }
    const state = await readFakeState();
    const del = state.calls.find((c) => c.method === "DELETE");
    expect(del?.query).toEqual({ sendUpdates: "none" });
    expect(state.events).toEqual({});
    expect(await getDb().select().from(interview)).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
  });

  it("audits `interview.scheduled` with ids, via, place kind and a count, and no address anywhere", async () => {
    const { hm, pat, sam } = await world();
    const result = await bookInterview(hm, sam, form({ interviewerIds: [pat.id] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [event] = await events("interview.scheduled");
    expect(event).toMatchObject({ recordType: "interview", recordId: result.data.interviewId, outcome: "allowed" });
    expect(event.details).toEqual({ applicationId: sam, via: "google", placeKind: "meet", interviewerCount: 2 });
    expect(JSON.stringify(event.details)).not.toContain("@");
  });
});

describe("interview types (story 14.2)", () => {
  it("the interview stores the type's label; the email and the event show it; it stays after the old list column changes", async () => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId: "video", lengthMinutes: 90 }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    expect((await getDb().select().from(interview))[0]).toMatchObject({ typeName: "Video", lengthMinutes: 90, placeKind: "meet" });
    expect((await emails())[0].text).toContain("Interview: Video");
    const event = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect(String((event.body as { description: string }).description)).toContain("Interview: Video");

    await getDb().update(schedulingSettings).set({ interviewTypes: [{ id: "video", name: "Renamed" }] });
    expect((await listInterviews(hm, sam, new Date())).items[0]).toMatchObject({ typeName: "Video", lengthMinutes: 90 });
  });

  it("the three types are Phone, Video and In person", () => {
    expect(INTERVIEW_TYPES.map((t) => [t.id, t.label])).toEqual([["phone", "Phone"], ["video", "Video"], ["in_person", "In person"]]);
  });

  it.each([
    ["phone", "Phone", "(630) 555-0142"],
    ["in_person", "In person", "Fellowship hall"],
  ])("a %s interview stores the label %s", async (typeId, typeName, place) => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId, placeKind: typeId, place }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ typeName });
  });

  it.each([30, 90])("a %i-minute length is accepted", async (lengthMinutes) => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ lengthMinutes }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ lengthMinutes });
  });

  it("any other length is refused", async () => {
    expect(INTERVIEW_LENGTHS).toEqual([30, 60, 90]);
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ lengthMinutes: 45 }))).toMatchObject({ ok: false, error: { fields: { lengthMinutes: "Choose 30, 60 or 90 minutes." } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });

  it("an unknown type is refused", async () => {
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ typeId: "nope" }))).toMatchObject({ ok: false, error: { fields: { typeId: expect.any(String) } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("where it happens", () => {
  it("a phone interview says we'll call the number, in the email and the Google event", async () => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId: "phone", placeKind: "phone", place: "630-555-0142" }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    expect((await emails())[0].text).toContain("We'll call you at (630) 555-0142");
    const event = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect((event.body as { location?: string }).location).toBe("We'll call you at (630) 555-0142");
  });

  it("an in-person interview needs an address", async () => {
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ typeId: "in_person", placeKind: "in_person", place: "  " }))).toMatchObject({ ok: false, error: { fields: { place: expect.any(String) } } });
  });
});

describe("book, `.ics` path (E14-REQ-16)", () => {
  it("not connected: the candidate and each staff interviewer get their own file; UID and SEQUENCE agree; one ATTENDEE each", async () => {
    const { hm, pat, lee, sam } = await world({ connected: false });
    const result = await bookInterview(hm, sam, form({ placeKind: "in_person", place: "Fellowship hall", interviewerIds: [pat.id, lee.id] }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    expect(result.data.via).toBe("ics");
    await flush();

    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ via: "ics", googleEventId: null, sequence: 0, calendarOwnerId: null, place: "Fellowship hall" });
    expect(row.icalUid).toBe(`interview-${row.id}@localhost:3000`);

    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "lee@example.org", "pat@example.org", "sam@example.org"]);
    expect(sent.every((s) => s.attachments?.length === 1)).toBe(true);
    for (const mail of sent) {
      const [file] = mail.attachments!;
      expect(file.filename).toBe("invite.ics");
      expect(file.contentType).toBe("text/calendar; method=REQUEST; charset=UTF-8");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content).toContain("SEQUENCE:0");
      expect(file.content).toMatch(/DTSTART:\d{8}T\d{6}Z/);
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
      // Nobody else's address, no token (INV-1, INV-8).
      const others = ["sam@example.org", "pat@example.org", "lee@example.org", "hm@example.org"].filter((a) => a !== mail.to);
      for (const other of others) expect(file.content).not.toContain(other);
      expect(file.content).not.toContain("/my/open/");
      expect(mail.replyTo).toBe("hm@example.org");
    }
    const candidate = sent.find((s) => s.to === "sam@example.org")!;
    expect(candidate.subject).toBe("Your interview is booked");
    expect(candidate.text).toContain("A calendar invite is attached");
    const staff = sent.find((s) => s.to === "pat@example.org")!;
    expect(staff.subject).toBe("Interview: Sam Rivera for Organist");
    expect(staff.text).toContain("Fellowship hall");
    expect(staff.text).toContain(`/roles/`);
    // The attachment is never stored with the message.
    const [m] = await getDb().select().from(message);
    expect(JSON.stringify(m)).not.toContain("BEGIN:VCALENDAR");

    const [sentEvent] = await events("interview.invites_sent");
    expect(sentEvent.details).toEqual({ sent: 3, failed: 0 });
    expect((await events("interview.scheduled"))[0].details).toMatchObject({ via: "ics", interviewerCount: 3 });
  });

  it("a staff send failing is counted and logged by interview id only; the booking stands", async () => {
    const { hm, pat, sam } = await world({ connected: false });
    expect((await bookInterview(hm, sam, form({ placeKind: "phone", place: "(630) 555-0100", interviewerIds: [pat.id] }))).ok).toBe(true);
    process.env.EMAIL_TRANSPORT = "resend-missing-key";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await flush();
    const failedLines = logged.mock.calls.filter((c) => c[0] === "interview.invite_failed");
    expect(failedLines).toHaveLength(2);
    expect(JSON.stringify(failedLines)).not.toContain("@");
    expect((await events("interview.invites_sent"))[0].details).toEqual({ sent: 0, failed: 2 });
    expect((await getDb().select().from(interview))).toHaveLength(1);
  });

  it("meet is refused by email (it needs the calendar), and Meet with no calendar connected is refused", async () => {
    const { hm, sam } = await world({ connected: false });
    const result = await bookInterview(hm, sam, form({ mode: "ics" }));
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { placeKind: expect.stringContaining("Google Meet needs the connected calendar") } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("a Sent `interview` message (E14-REQ-17, INV-5)", () => {
  it("counts as contact", async () => {
    const { hm, sam } = await world();
    expect((await bookInterview(hm, sam, form())).ok).toBe(true);
    await flush();
    const { lastContact } = await listContacts(hm, sam, new Date());
    expect(lastContact).toBeTruthy();
    expect(lastContact?.noContact).toBe(false);
  });

  it("a Failed one shows no Retry and no Send again", async () => {
    const { hm, sam } = await world();
    expect((await bookInterview(hm, sam, form())).ok).toBe(true);
    process.env.EMAIL_TRANSPORT = "resend-missing-key";
    vi.spyOn(console, "error").mockImplementation(() => {});
    await flush();
    const [item] = await listMessages(hm, sam);
    expect(item).toMatchObject({ kind: "interview", status: "failed", retryable: false, resendable: false });
  });
});

describe("validation and permissions (E14-REQ-11, 13)", () => {
  it("refuses an http video link, a 1,001 character note, a past start and a bad length; nothing is saved", async () => {
    const { hm, sam } = await world({ connected: false });
    const bad = await bookInterview(
      hm,
      sam,
      form({ mode: "ics", placeKind: "video", place: "http://video.example.org/x", note: "n".repeat(1001), startsAt: new Date(Date.now() - 3600_000).toISOString(), lengthMinutes: 5 }),
    );
    expect(bad).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { place: expect.stringContaining("https://"), note: expect.any(String), startsAt: expect.any(String), lengthMinutes: expect.any(String) } } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect((await bookInterview(hm, sam, form({ mode: "ics", placeKind: "video", place: "https://video.example.org/x" }))).ok).toBe(true);
  });

  it("an interviewer who can't send messages is refused, and the refusal is recorded", async () => {
    const { chad, sam } = await world();
    const result = await bookInterview(chad, sam, form());
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await events("interview.scheduled")).map((e) => e.outcome)).toEqual(["refused"]);
    expect(await getDb().select().from(interview)).toEqual([]);
  });

  it("an application with an outcome, an archived candidate and a candidate with no email can't be booked", async () => {
    const { hm, sam, role: r } = await world({ connected: false });
    const noEmail = await addCandidateOk(hm, r.id, { name: "Dana NoEmail", phone: "(630) 555-0101" });
    expect(await bookInterview(hm, noEmail, form({ mode: "ics", placeKind: "in_person", place: "Hall" }))).toMatchObject({ ok: false, error: { code: "no_email" } });
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No fit", decidedAt: new Date() }).where(eq(application.id, sam));
    expect(await bookInterview(hm, sam, form({ mode: "ics", placeKind: "in_person", place: "Hall" }))).toMatchObject({ ok: false, error: { code: "closed" } });
  });

  it("a deactivated user can't be an interviewer, and the same start can't be booked twice for one application", async () => {
    const { hm, sam } = await world({ connected: false });
    const gone = await addUser({ email: "gone@example.org", name: "Gone Staff", appRole: "interviewer", active: false });
    const base = form({ mode: "ics", placeKind: "in_person", place: "Hall" });
    expect(await bookInterview(hm, sam, { ...base, interviewerIds: [gone.id] })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { interviewerIds: expect.any(String) } } });
    expect((await bookInterview(hm, sam, base)).ok).toBe(true);
    expect(await bookInterview(hm, sam, base)).toMatchObject({ ok: false, error: { code: "duplicate" } });
    expect(await getDb().select().from(interview)).toHaveLength(1);
  });

  it("interviewers are active staff only; an unknown id is refused", async () => {
    const { hm, sam } = await world({ connected: false });
    const result = await bookInterview(hm, sam, form({ mode: "ics", placeKind: "in_person", place: "Hall", interviewerIds: ["0193a000-0000-7000-8000-00000000dead"] }));
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { interviewerIds: expect.any(String) } } });
  });
});

describe("the dialog's data (E14-REQ-11, 12)", () => {
  it("connected: reads free/busy and offers the owner; not connected: no busy and the scheduler as owner", async () => {
    const { hm, hmId, pat } = await world();
    await writeFakeState({ ...freshFakeState(), busy: [{ start: "2027-01-11T16:00:00Z", end: "2027-01-11T17:00:00Z" }] });
    const data = await loadScheduleData(hm, (await getDb().select({ id: application.id }).from(application))[0].id);
    expect(data).toMatchObject({ ok: true, data: { connected: true, ownerId: hmId, ownerName: "Hana Manager", busy: [{ start: "2027-01-11T16:00:00.000Z", end: "2027-01-11T17:00:00.000Z" }] } });
    if (data.ok) expect(data.data.staff.map((s) => s.id)).toContain(pat.id);
  });

  it("a free/busy failure leaves busy null (the dialog says \"Couldn't read your calendar\")", async () => {
    const { hm } = await world();
    await writeFakeState({ ...freshFakeState(), freeBusyFailures: 5 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const data = await loadScheduleData(hm, (await getDb().select({ id: application.id }).from(application))[0].id);
    expect(data).toMatchObject({ ok: true, data: { connected: true, busy: null } });
  });

  it("no calendar: not connected, the scheduler is the owner", async () => {
    const { hm, hmId, sam } = await world({ connected: false });
    expect(await loadScheduleData(hm, sam)).toMatchObject({ ok: true, data: { connected: false, ownerId: hmId, busy: null } });
  });
});

describe("the Interviews card (E14-REQ-18)", () => {
  it("lists the interview for an interviewer with candidate.view; Held once its end has passed; the disconnected note", async () => {
    const { hm, chad, sam, pat } = await world();
    const result = await bookInterview(hm, sam, form({ interviewerIds: [pat.id] }));
    expect(result.ok).toBe(true);
    const view = await listInterviews(chad, sam, new Date());
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toMatchObject({ title: "Phone screen", status: "scheduled", held: false, via: "google", interviewers: ["Hana Manager", "Pat Panel"] });
    expect(view.calendarDisconnected).toBe(false);

    const later = new Date(Date.now() + 4 * 86_400_000);
    expect((await listInterviews(chad, sam, later)).items[0].held).toBe(true);
    await getDb().delete(calendarConnection);
    expect((await listInterviews(chad, sam, later)).calendarDisconnected).toBe(true);
    expect((await events("interview.listed")).length).toBeGreaterThan(0);
  });
});

describe("purge and delete candidate (E14-REQ-19)", () => {
  const AFTER = new Date(Math.max(Date.now(), PURGE_STARTS_ON.getTime()) + 400 * 86_400_000);

  async function seedTwo(hm: UserActor, sam: string) {
    const future = await bookInterview(hm, sam, form({ startsAt: startIn(3) }));
    const past = await bookInterview(hm, sam, form({ startsAt: startIn(5) }));
    if (!future.ok || !past.ok) throw new Error("seed failed");
    // The second one has already happened.
    await getDb().update(interview).set({ startsAt: new Date(Date.now() - 5 * 86_400_000) }).where(eq(interview.id, past.data.interviewId));
    await flush();
    await clearEmails();
    return { future: future.data.interviewId, past: past.data.interviewId };
  }

  it("the daily purge deletes the rows, and after the commit the one future Google event silently (sendUpdates=none)", async () => {
    const { hm, hmId, sam, role: r } = await world();
    const { future } = await seedTwo(hm, sam);
    const before = (await readFakeState()).calls.length;
    await getDb().update(role).set({ status: "closed", attachmentCount: 0, closedAt: new Date("2025-06-01T12:00:00Z"), closedBy: hmId }).where(eq(role.id, r.id));
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "Closed", decidedAt: new Date("2025-06-01T12:00:00Z") }).where(eq(application.id, sam));

    const run = await runDailyPurge(AFTER);
    expect(run).toMatchObject({ applicationsPurged: 1, applicationsFailed: 0 });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect(await getDb().select().from(interviewInterviewer)).toEqual([]);
    const deletes = (await readFakeState()).calls.slice(before).filter((c) => c.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]).toMatchObject({ path: expect.stringContaining(eventIdOf(future)), query: { sendUpdates: "none" } });
    // The audit of the purge never holds an event id (ids and counts only).
    expect(JSON.stringify((await events("record.purged"))[0].details)).not.toContain(eventIdOf(future));
  });

  it("delete candidate deletes the same future event after the commit, silently", async () => {
    const { hm, sam } = await world();
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    const { future } = await seedTwo(hm, sam);
    const before = (await readFakeState()).calls.length;
    const result = await deleteCandidate(admin, sam, { confirmName: "Sam Rivera" });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(await getDb().select().from(interview)).toEqual([]);
    const deletes = (await readFakeState()).calls.slice(before).filter((c) => c.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]).toMatchObject({ path: expect.stringContaining(eventIdOf(future)), query: { sendUpdates: "none" } });
  });

  it("a failing delete is logged by kind only; nothing is deleted when no calendar is connected", async () => {
    const { hm, sam } = await world();
    const { future } = await seedTwo(hm, sam);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await writeFakeState({ ...(await readFakeState()), revoked: true });
    await deleteGoogleEventsAfterCommit([eventIdOf(future)]);
    expect(logged.mock.calls.filter((c) => c[0] === "interview.google_delete_failed")).toEqual([["interview.google_delete_failed", { kind: "invalid_grant" }]]);

    await getDb().delete(calendarConnection);
    const calls = (await readFakeState()).calls.length;
    await deleteGoogleEventsAfterCommit([eventIdOf(future)]);
    expect((await readFakeState()).calls.length).toBe(calls);
  });
});
