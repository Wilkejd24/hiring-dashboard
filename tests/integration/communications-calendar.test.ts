// Story 22.9: the calendar and the events copied from Planning Center, which is never called here. Every person and event is made up.
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { getAskForm, listMyRequests, sendRequest, takeBackRequest } from "@/data/access/communication-requests";
import { connectPlanningCenter, disconnectPlanningCenter, getCalendar, getPlanningCenterSetup, refreshEvents, skipEvent } from "@/data/access/communications-calendar";
import { addItem, addToPlan, getItem } from "@/data/access/communications";
import { weekWords } from "@/data/communications/days";
import { eventsOf } from "@/data/communications/planning-center";
import { blankAnswers } from "@/data/communications/request";
import { PlanningCenterError, readCalendar, setPlanningCenterForTests } from "@/data/platform/planning-center";
import { actorFor, addUser, auditEvents, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");
const later = (days: number, minutes = 0) => new Date(NOW.getTime() + days * 86_400_000 + minutes * 60_000);
const KEY = { id: "made-up-id", secret: "made-up-secret" };

type Made = { id: string; name: string; starts: string; told?: string; recurrence?: string; location?: string | null; shown?: boolean; allDay?: boolean };
const page = (rows: Made[], next?: string) => ({
  data: rows.map((r, i) => ({
    type: "EventInstance",
    id: `${r.id}-${i}`,
    attributes: { name: r.name, starts_at: r.starts, published_starts_at: r.told ?? null, all_day_event: r.allDay ?? false, recurrence: r.recurrence ?? "None", location: r.location ?? null },
    relationships: { event: { data: { type: "Event", id: r.id } } },
  })),
  included: rows.map((r) => ({ type: "Event", id: r.id, attributes: { name: r.name, visible_in_church_center: r.shown ?? true } })),
  links: next ? { next } : {},
});
const PARENTS: Made = { id: "1", name: "Parent night", starts: "2027-01-23T00:00:00Z", told: "2027-01-23T00:30:00Z", location: "Room 12 - 1 Elm Street, Springfield" };
const COURSE: Made[] = ["2027-01-13", "2027-01-20", "2027-01-27"].map((d) => ({ id: "2", name: "Cooking course", starts: `${d}T18:00:00Z`, recurrence: "CustomDates" }));
const CHOIR: Made = { id: "3", name: "Choir practice", starts: "2026-12-30T00:00:00Z", recurrence: "Weekly" };
const AWAY: Made = { id: "4", name: "Riley is away", starts: "2026-12-29T06:00:00Z", allDay: true, shown: false };

let admin: UserActor, lead: UserActor, sam: UserActor;
let answer: () => unknown;
const calls: string[] = [];

beforeEach(async () => {
  vi.stubEnv("GOOGLE_TOKEN_KEY", Buffer.alloc(32, 7).toString("base64"));
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  await setCommunicationsManager(avery.id, true);
  lead = actorFor({ ...avery, communicationsAccess: true });
  await giveCommunicationsTo("everyone");
  calls.length = 0;
  answer = () => page([PARENTS, ...COURSE, CHOIR, AWAY]);
  setPlanningCenterForTests(async (path) => {
    calls.push(path);
    return answer();
  });
});
afterEach(() => {
  setPlanningCenterForTests(null);
  vi.unstubAllEnvs();
});

const connect = async () => expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: true, data: { events: 4 } });
const calendar = (actor: UserActor, now = NOW, from?: string) => getCalendar(actor, from, 6, now);
const names = (rows: { name: string }[]) => rows.map((r) => r.name);
const rows = async (table: string) => (await ownerDb().execute(sql.raw(`SELECT * FROM ${table}`))).rows;
const planIt = async (actor = sam) => {
  const sent = await sendRequest(actor, { what: "An evening for parents", audience: "Parents", when: "date", date: "2027-01-22", note: "", answers: { ...blankAnswers(), needs: ["tell"], text: { why: "Rest", action: "Come" } }, askedBy: "", eventId: "1" }, NOW);
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  return sent.data.id;
};

describe("reading Planning Center", () => {
  it("keeps each event once, on its first day, with the time and place people are told", () => {
    const events = eventsOf([page([...COURSE].reverse()), page([PARENTS, CHOIR, AWAY])], "2026-12-24")!;
    expect(events).toEqual([
      { id: "2", name: "Cooking course", onDate: "2027-01-13", time: "12:00 PM", place: "", listed: true },
      { id: "1", name: "Parent night", onDate: "2027-01-22", time: "6:30 PM", place: "Room 12", listed: true },
      { id: "3", name: "Choir practice", onDate: "2026-12-29", time: "6:00 PM", place: "", listed: false },
      { id: "4", name: "Riley is away", onDate: "2026-12-29", time: "", place: "", listed: false },
    ]);
  });

  it("starts from today, passes over what it can't read, and gives up on a page that isn't one", () => {
    expect(eventsOf([page(COURSE)], "2027-01-14")![0]!.onDate).toBe("2027-01-20");
    expect(eventsOf([{ data: [{ odd: true }, ...page([PARENTS]).data] }], "2026-12-24")).toHaveLength(1);
    expect(eventsOf([{ errors: [] }], "2026-12-24")).toBeNull();
  });

  it("follows the pages, and never takes a cut-off list for the whole", async () => {
    let n = 0;
    setPlanningCenterForTests(async () => page([PARENTS], n++ === 0 ? "more" : undefined));
    expect(await readCalendar(KEY, NOW, later(30))).toHaveLength(2);
    setPlanningCenterForTests(async () => page([PARENTS], "more"));
    await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("calls the calendar only, with the key in its header, and says no more than the kind of a failure", async () => {
    setPlanningCenterForTests(null);
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("secret words", { status: 401 }));
    try {
      const error = await readCalendar(KEY, NOW, later(30)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PlanningCenterError);
      expect(String(error)).toBe("PlanningCenterError: Planning Center call failed: refused");
      const [url, init] = fetched.mock.calls[0]!;
      expect(String(url)).toMatch(/^https:\/\/api\.planningcenteronline\.com\/calendar\/v2\/event_instances\?/);
      expect(String(url)).not.toContain("made-up");
      expect(init?.method ?? "GET").toBe("GET");
      expect((init?.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa("made-up-id:made-up-secret")}`);
      // Workers refuses "error", so a redirect is told apart by its answer.
      expect(init?.redirect).toBe("manual");
      fetched.mockClear();
      fetched.mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://elsewhere.example.org/" } }));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
      expect(fetched).toHaveBeenCalledTimes(1);
      fetched.mockResolvedValue(new Response("x".repeat(5_000_001)));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
      fetched.mockRejectedValue(new Error("made-up-secret"));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable", message: "Planning Center call failed: unavailable" });
    } finally {
      fetched.mockRestore();
    }
  });
});

describe("connecting", () => {
  it("is for admins alone, not for communications access", async () => {
    for (const actor of [sam, lead]) {
      await expect(getPlanningCenterSetup(actor)).rejects.toThrow(AccessRefusedError);
      expect(await connectPlanningCenter(actor, KEY, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await disconnectPlanningCenter(actor)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect((await calendar(actor)).events?.mayConnect ?? false).toBe(false);
    }
    expect((await calendar(admin)).events!.mayConnect).toBe(true);
    expect(await skipEvent(sam, "1", true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(calls).toEqual([]);
  });

  it("keeps the key sealed, and shows and records none of it", async () => {
    await connect();
    const [row] = await rows("planning_center_connection");
    expect(Buffer.from(row!.sealed as Buffer).toString("latin1")).not.toContain("made-up");
    expect(await getPlanningCenterSetup(admin)).toEqual({ ready: true, connection: { by: "Ada Admin", at: "2026-12-24", readAt: "December 24 at 12:00 PM", refused: false } });
    const told = JSON.stringify(await auditEvents());
    expect(told).toContain("planning_center.connected");
    expect(told).not.toMatch(/made-up|Parent night/);
  });

  it("keeps nothing when the key is refused, unanswered or can't be sealed", async () => {
    answer = () => {
      throw new PlanningCenterError("refused");
    };
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    answer = () => ({ odd: true });
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(await connectPlanningCenter(admin, { id: " ", secret: "" }, NOW)).toMatchObject({ ok: false, error: { fields: { id: expect.any(String), secret: expect.any(String) } } });
    const refusals = (await auditEvents()).filter((e) => e.action === "planning_center.key_refused");
    expect(refusals).toMatchObject([{ outcome: "refused", details: { rule: "not_accepted" } }]);
    expect(JSON.stringify(refusals)).not.toContain("made-up");
    vi.stubEnv("GOOGLE_TOKEN_KEY", "");
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "not_ready" } });
    expect(await getPlanningCenterSetup(admin)).toEqual({ ready: false, connection: null });
    expect(await rows("planning_center_connection")).toEqual([]);
  });

  it("forgets the key and the events, and leaves the requests", async () => {
    await connect();
    await planIt();
    expect(await disconnectPlanningCenter(admin)).toMatchObject({ ok: true });
    expect(await rows("planning_center_event")).toEqual([]);
    expect(await rows("planning_center_connection")).toEqual([]);
    expect(await rows("communication_request")).toHaveLength(1);
    expect((await calendar(lead)).events!.connection).toBe("none");
  });
});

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
    answer = () => page([{ ...PARENTS, starts: "2027-01-24T00:00:00Z", told: undefined }, { id: "9", name: "Serve day", starts: "2027-02-06T15:00:00Z" }]);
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
    answer = () => page(COURSE);
    await refreshEvents(later(23)); // January 16: it has begun.
    expect(await rows("planning_center_event")).toMatchObject([{ id: "2", on_date: expect.anything(), skipped_at: expect.anything() }]);
    expect((await calendar(lead, later(23))).events!.unplanned).toEqual([]);
    // Something weekly moves on to its next time.
    answer = () => page([...COURSE, { ...CHOIR, starts: "2027-01-20T00:00:00Z" }]);
    await refreshEvents(later(24));
    expect((await calendar(lead, later(24))).events!.routine).toEqual([{ id: "3", name: "Choir practice", day: "2027-01-19" }]);
    answer = () => page([{ ...COURSE[0]!, starts: "2027-04-14T17:00:00Z" }]);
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
    answer = () => page([{ ...PARENTS, starts: "2027-01-24T00:00:00Z", told: undefined }, ...COURSE]);
    await refreshEvents(later(0, 31));
    expect((await getItem(lead, snack, NOW))!).toMatchObject({ item: { eventDate: "2027-01-23" }, event: { day: "2027-01-23" } });
    expect((await getItem(lead, aprons, NOW))!.item.eventDate).toBe("2027-01-13");
    expect((await calendar(lead)).events!.unplanned).toEqual([]);
    answer = () => page([{ ...COURSE[0]!, starts: "2027-04-14T17:00:00Z" }]);
    await refreshEvents(later(40));
    expect((await getItem(lead, aprons, NOW))!).toMatchObject({ item: { eventDate: "2027-01-13" }, event: null });
    expect(names((await calendar(lead, later(40))).events!.unplanned)).toEqual(["Cooking course"]);
  });

  it("keeps what it has when Planning Center doesn't answer, and says so when the key is refused", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await connect();
      answer = () => {
        throw new PlanningCenterError("unavailable");
      };
      await refreshEvents(later(0, 31));
      expect((await calendar(lead)).events).toMatchObject({ connection: "on", readAt: "December 24 at 12:00 PM", unplanned: [{}, {}] });
      answer = () => {
        throw new PlanningCenterError("refused");
      };
      await refreshEvents(later(0, 62));
      expect((await calendar(lead)).events).toMatchObject({ connection: "refused", unplanned: [{}, {}] });
      expect((await auditEvents()).filter((e) => e.action === "planning_center.key_refused")).toMatchObject([{ details: { rule: "stopped_working" } }]);
      await refreshEvents(later(1));
      expect(calls).toHaveLength(3);
      expect(JSON.stringify(quiet.mock.calls)).not.toMatch(/made-up|Parent/);
      // A new key puts it right, and what was left out stays so.
      answer = () => page([PARENTS, ...COURSE, CHOIR, AWAY]);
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
