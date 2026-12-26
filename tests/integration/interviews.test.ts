// Booking through Google Calendar.

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { bookInterview } from "@/data/access/interviews";
import { message } from "@/data/comms/schema";
import { eventIdOf } from "@/data/hiring/interviews";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { freshFakeState, readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { ownerDb } from "./helpers";
import { OWNER_GOOGLE, tasks, flush, world, startIn, form, emails, events, setUpFile } from "./interviews-setup";

setUpFile();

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
