// Events with no plan, keeping up to date, the log and the weeks.

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { takeBackRequest } from "@/data/access/communications-asking";
import { getAskForm, listMyRequests } from "@/data/access/communications-requests";
import { getPlanningCenterSetup, refreshEvents, skipEvent } from "@/data/access/communications-calendar";
import { addItem, addToPlan, getItem } from "@/data/access/communications";
import { weekWords } from "@/data/communications/days";
import { PlanningCenterError } from "@/data/platform/planning-center";
import { actorFor, addUser, auditEvents, giveCommunicationsTo, ownerDb } from "./helpers";
import {
  NOW,
  later,
  page,
  PARENTS,
  COURSE,
  CHOIR,
  AWAY,
  admin,
  lead,
  sam,

  calls,
  connect,
  calendar,
  names,
  rows,
  planIt,
  setUpFile,
  setAnswer,
} from "./communications-calendar-setup";

setUpFile();

describe("events with no plan", () => {
  it("lists published ones that aren't routine, and keeps the rest one press away", async () => {
    expect((await calendar(lead)).events).toEqual({ connection: "none", mayConnect: false, readAt: null, unplanned: [], skipped: [], routine: [] });
    await connect();
    const { events, happening } = await calendar(lead);
    expect(names(events!.unplanned)).toEqual(["Cooking course", "Parent night"]);
    expect(names(events!.routine)).toEqual(["Choir practice", "Riley is away"]);
    expect(happening.map((h) => [h.title, h.day, h.state])).toEqual([
      ["Cooking course", "2027-01-13", "unplanned"],
      ["Parent night", "2027-01-22", "unplanned"],
    ]);
  });

  it("shows staff what is happening, not what has no plan or was left out", async () => {
    await connect();
    const { events, happening, open } = await calendar(sam);
    expect(events).toBeNull();
    expect(open).toEqual([]);
    expect(happening.map((h) => [h.title, h.state, h.href])).toEqual([
      ["Cooking course", "on", "/communications/requests/new?event=2"],
      ["Parent night", "on", "/communications/requests/new?event=1"],
    ]);
    // What isn't published can't be opened by its number either.
    expect((await getAskForm(sam, null, NOW, "4")).event).toBeNull();
    expect((await getAskForm(lead, null, NOW, "4")).event).toMatchObject({ name: "Riley is away" });
  });

  it("fills in the form, and counts as planned until the request is taken back", async () => {
    await connect();
    expect((await getAskForm(sam, null, NOW, "1")).event).toEqual({ id: "1", name: "Parent night", date: "2027-01-22", time: "6:30 PM", place: "Room 12" });
    expect((await getAskForm(sam, null, NOW, "nothing")).event).toBeNull();
    const id = await planIt();
    const after = await calendar(lead);
    expect(names(after.events!.unplanned)).toEqual(["Cooking course"]);
    // Told once, by the request, whatever it is called there.
    expect(after.happening.filter((h) => h.day === "2027-01-22").map((h) => [h.title, h.state])).toEqual([["An evening for parents", "waiting"]]);
    // Someone who may not see that request still sees the event.
    const riley = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "staff" }));
    expect((await calendar(riley)).happening.filter((h) => h.day === "2027-01-22")).toEqual([{ key: "1", href: null, title: "Parent night", day: "2027-01-22", state: "on" }]);
    expect(await takeBackRequest(sam, id, (await listMyRequests(sam))[0]!.stamp)).toMatchObject({ ok: true });
    expect(names((await calendar(lead)).events!.unplanned)).toEqual(["Cooking course", "Parent night"]);
  });

  it("knows something of the same name and day already on the plan", async () => {
    await connect();
    const added = await addItem(lead, { title: "parent NIGHT", audience: "", level: 3, when: "event", eventDate: "2027-01-22", eventTime: "", startDate: "", weeks: "", ownerId: lead.userId, notes: "" }, NOW);
    expect(added).toMatchObject({ ok: true });
    const { events, happening } = await calendar(lead);
    expect(names(events!.unplanned)).toEqual(["Cooking course"]);
    expect(happening.filter((h) => h.day === "2027-01-22")).toHaveLength(1);
  });

  it("leaves one out and puts it back, and still shows it happening", async () => {
    await connect();
    expect(await skipEvent(lead, "1", true)).toMatchObject({ ok: true });
    const { events, happening } = await calendar(lead);
    expect(names(events!.unplanned)).toEqual(["Cooking course"]);
    expect(names(events!.skipped)).toEqual(["Parent night"]);
    expect(happening.find((h) => h.key === "1")!.state).toBe("on");
    expect(await skipEvent(lead, "1", false)).toMatchObject({ ok: true });
    expect(names((await calendar(lead)).events!.unplanned)).toHaveLength(2);
    expect(await skipEvent(lead, "nothing", true)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("keeping up to date", () => {
  it("asks at most every half hour, and follows what changed there", async () => {
    await connect();
    await skipEvent(lead, "1", true);
    await refreshEvents(later(0, 10));
    expect(calls).toHaveLength(1);
    // Moved a day, the course gone, and one that is new.
    setAnswer(() => page([{ ...PARENTS, starts: "2027-01-24T00:00:00Z", told: undefined }, { id: "9", name: "Serve day", starts: "2027-02-06T15:00:00Z" }]));
    await Promise.all([refreshEvents(later(0, 31)), refreshEvents(later(0, 31))]);
    expect(calls).toHaveLength(2);
    const { events } = await calendar(lead);
    expect(events!.skipped).toEqual([{ id: "1", name: "Parent night", day: "2027-01-23" }]);
    expect(names(events!.unplanned)).toEqual(["Serve day"]);
    expect(events!.routine).toEqual([]);
  });

  it("doesn't bring a course up again each week, but does bring up a new run of it", async () => {
    await connect();
    await skipEvent(lead, "2", true);
    setAnswer(() => page(COURSE));
    await refreshEvents(later(23)); // January 16: it has begun.
    expect(await rows("planning_center_event")).toMatchObject([{ id: "2", on_date: expect.anything(), skipped_at: expect.anything() }]);
    expect((await calendar(lead, later(23))).events!.unplanned).toEqual([]);
    // Something weekly moves on to its next time.
    setAnswer(() => page([...COURSE, { ...CHOIR, starts: "2027-01-20T00:00:00Z" }]));
    await refreshEvents(later(24));
    expect((await calendar(lead, later(24))).events!.routine).toEqual([{ id: "3", name: "Choir practice", day: "2027-01-19" }]);
    setAnswer(() => page([{ ...COURSE[0]!, starts: "2027-04-14T17:00:00Z" }]));
    await refreshEvents(later(40));
    expect((await calendar(lead, later(40))).events!.unplanned).toEqual([{ id: "2", name: "Cooking course", day: "2027-04-14" }]);
  });

  it("takes what was added for an event along to its new day, but not to a new run", async () => {
    await connect();
    const stage = (await calendar(lead)).plan.places.find((p) => p.name === "Stage")!.id;
    const add = async (title: string, eventId: string) => {
      const added = await addToPlan(lead, { title, places: [{ placeId: stage, days: ["2027-01-03"] }], notes: "", audience: "", eventId }, NOW);
      if (!added.ok) throw new Error(added.error.message);
      return added.data.id;
    };
    const [snack, aprons] = [await add("Bring a snack", "1"), await add("Bring an apron", "2")];
    setAnswer(() => page([{ ...PARENTS, starts: "2027-01-24T00:00:00Z", told: undefined }, ...COURSE]));
    await refreshEvents(later(0, 31));
    expect((await getItem(lead, snack, NOW))!).toMatchObject({ item: { eventDate: "2027-01-23" }, event: { day: "2027-01-23" } });
    expect((await getItem(lead, aprons, NOW))!.item.eventDate).toBe("2027-01-13");
    expect((await calendar(lead)).events!.unplanned).toEqual([]);
    setAnswer(() => page([{ ...COURSE[0]!, starts: "2027-04-14T17:00:00Z" }]));
    await refreshEvents(later(40));
    expect((await getItem(lead, aprons, NOW))!).toMatchObject({ item: { eventDate: "2027-01-13" }, event: null });
    expect(names((await calendar(lead, later(40))).events!.unplanned)).toEqual(["Cooking course"]);
  });

  it("keeps what it has when Planning Center doesn't answer, and says so when the key is refused", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await connect();
      setAnswer(() => {
        throw new PlanningCenterError("unavailable");
      });
      await refreshEvents(later(0, 31));
      expect((await calendar(lead)).events).toMatchObject({ connection: "on", readAt: "December 24 at 12:00 PM", unplanned: [{}, {}] });
      setAnswer(() => {
        throw new PlanningCenterError("refused");
      });
      await refreshEvents(later(0, 62));
      expect((await calendar(lead)).events).toMatchObject({ connection: "refused", unplanned: [{}, {}] });
      expect((await auditEvents()).filter((e) => e.action === "planning_center.key_refused")).toMatchObject([{ details: { rule: "stopped_working" } }]);
      await refreshEvents(later(1));
      expect(calls).toHaveLength(3);
      expect(JSON.stringify(quiet.mock.calls)).not.toMatch(/made-up|Parent/);
      // A new key puts it right, and what was left out stays so.
      setAnswer(() => page([PARENTS, ...COURSE, CHOIR, AWAY]));
      await connect();
      expect((await getPlanningCenterSetup(admin)).connection!.refused).toBe(false);
    } finally {
      quiet.mockRestore();
    }
  });
});

describe("the access log, with the two reads side by side (story 19.12)", () => {
  const since = async (run: () => Promise<unknown>) => {
    const before = (await auditEvents()).length;
    await run();
    return (await auditEvents()).slice(before).map((e) => [e.action, e.outcome]);
  };

  it("writes the plan's line and then the calendar's", async () => {
    expect(await since(() => calendar(admin))).toEqual([["communication_plan.viewed", "allowed"], ["communication_calendar.viewed", "allowed"]]);
    expect(await since(() => calendar(sam))).toEqual([["communication_plan.viewed", "allowed"], ["communication_calendar.viewed", "allowed"]]);
  });

  it("writes one refusal, the plan's, for someone without Communications", async () => {
    await giveCommunicationsTo("admins");
    expect(await since(() => expect(calendar(sam)).rejects.toBeInstanceOf(AccessRefusedError))).toEqual([["communication_plan.viewed", "refused"]]);
  });

  it("writes no line at all when the plan cannot be read, though the other read is under way", async () => {
    await ownerDb().execute(sql`ALTER TABLE communication_place RENAME TO communication_place_away`);
    try {
      expect(await since(() => expect(calendar(admin)).rejects.toThrow())).toEqual([]);
    } finally {
      await ownerDb().execute(sql`ALTER TABLE communication_place_away RENAME TO communication_place`);
    }
  });
});

describe("the weeks", () => {
  it("says which weeks still have a spot, for whoever plans", async () => {
    const added = await addItem(lead, { title: "Serve day", audience: "", level: 2, when: "event", eventDate: "2027-01-09", eventTime: "", startDate: "", weeks: "", ownerId: lead.userId, notes: "" }, NOW);
    expect(added).toMatchObject({ ok: true });
    const { plan, open } = await calendar(lead);
    const stage = plan.places.find((p) => p.name === "Stage")!.id;
    // The two Sundays before it are taken.
    expect(open.filter((o) => o.startsWith(stage)).map((o) => o.split(":")[1])).toEqual(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
  });

  it("names a week in words", () => {
    expect(weekWords("2027-01-04")).toBe("January 4 to 10");
    expect(weekWords("2026-12-28")).toBe("December 28 to January 3");
  });
});
