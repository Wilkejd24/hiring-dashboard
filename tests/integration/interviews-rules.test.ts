// Who and what may be booked, the dialog, the card and deleting.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { bookInterview, deleteGoogleEventsAfterCommit, listInterviews, loadScheduleData } from "@/data/access/interviews";
import { deleteCandidate } from "@/data/access/candidates";
import { runDailyPurge } from "@/data/access/purge";
import { eventIdOf } from "@/data/hiring/interviews";
import { application, calendarConnection, interview, interviewInterviewer, role } from "@/data/hiring/schema";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";
import { getDb } from "@/data/platform/db";
import { freshFakeState, readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { actorFor, addCandidateOk, addUser, clearEmails } from "./helpers";
import { flush, world, startIn, form, events, setUpFile } from "./interviews-setup";

setUpFile();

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
