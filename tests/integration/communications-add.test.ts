// Story 22.11: adding straight to the plan, without a request. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { addToPlan, getItem, getPlan, getToDo, updateItem } from "@/data/access/communications";
import { getCalendar } from "@/data/access/communications-calendar";
import { addDesignToItem } from "@/data/access/communications-design";
import { getBrief } from "@/data/access/communications-brief";
import { channelsOf } from "@/app/(staff)/communications/week";
import { dayNote, nextFree, partsOf } from "@/data/communications/adding";
import type { AddInput, PlaceRule } from "@/data/communications/model";
import { actorFor, addUser, auditEvents, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");
const TODAY = "2026-12-24";

describe("where and when", () => {
  const place = (id: string, name: string, columnName: string, weekday: number | null, spots: number | null, insteadOf: string | null = null): PlaceRule => ({ id, name, columnName, icon: "mic", weekday, spots, position: 1, inUse: true, firstOnly: false, insteadOf, weeks: {} });
  const stage = [place("stage", "Stage", "Stage", 0, 1)];
  const top = place("top", "Friday email, featured", "Friday email", 5, 1, "next"), next = place("next", "Friday email, coming up", "Friday email", 5, 2);
  const slides = [place("pre", "Pre-service slides", "Slides", 0, 1), place("lobby", "Lobby slides", "Slides", 0, 1)];

  it("offers all of a channel at once, unless one place stands in for another", () => {
    expect(partsOf(stage, "Stage").map((p) => p.label)).toEqual(["Stage"]);
    expect(partsOf([top, next], "Friday email").map((p) => p.label)).toEqual(["Coming up", "Featured"]);
    expect(partsOf(slides, "Slides").map((p) => [p.label, p.places.length])).toEqual([["Pre-service and lobby", 2], ["Pre-service", 1], ["Lobby", 1]]);
  });

  it("starts on the next usual day with room in all of them", () => {
    expect(nextFree(stage, {}, TODAY)).toBe("2026-12-27");
    expect(nextFree(stage, { "stage:2026-12-21": 1, "stage:2026-12-28": 1 }, TODAY)).toBe("2027-01-10");
    expect(nextFree(slides, { "pre:2026-12-21": 1, "lobby:2026-12-28": 1 }, TODAY)).toBe("2027-01-10");
    // The usual day may be today; one already gone by this week is not offered.
    expect(nextFree([place("s", "Social", "Social", 4, null)], {}, TODAY)).toBe(TODAY);
    expect(nextFree([place("t", "Note", "Note", 2, null)], {}, TODAY)).toBe("2026-12-29");
    expect(nextFree([place("p", "Print", "Print", null, null)], {}, TODAY)).toBe("2026-12-31");
    // Nothing free in a year: the next one, and it says so.
    const full = new Proxy({}, { get: () => 9 }) as Record<string, number>;
    expect(nextFree(stage, full, TODAY)).toBe("2026-12-27");
    expect(dayNote(stage, full, TODAY, "2026-12-27")).toEqual({ words: "Sunday, December 27. That week is already full.", full: true });
  });

  it("says why it starts later than the next one", () => {
    const one = { "stage:2026-12-21": 1 }, two = { ...one, "stage:2026-12-28": 1 };
    expect(dayNote(stage, {}, TODAY, "2026-12-27").words).toBe("Sunday, December 27");
    expect(dayNote(stage, one, TODAY, "2027-01-03").words).toBe("Sunday, January 3. December 27 is full.");
    expect(dayNote(stage, two, TODAY, "2027-01-10").words).toBe("Sunday, January 10. The weeks before are full.");
    expect(dayNote(stage, two, TODAY, "2027-01-17").words).toBe("Sunday, January 17");
  });
});

describe("adding it", () => {
  let lead: UserActor, sam: UserActor;
  let id: (name: string) => string;

  beforeEach(async () => {
    await resetDatabase();
    sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
    await setCommunicationsManager(avery.id, true);
    lead = actorFor({ ...avery, communicationsAccess: true });
    await giveCommunicationsTo("everyone");
    const { places } = await getPlan(lead, undefined, 1, NOW);
    id = (name) => places.find((p) => p.name === name)!.id;
    await ownerDb().execute(sql`INSERT INTO planning_center_event (id, name, on_date, listed) VALUES ('1', 'Parent night', '2027-01-22', true), ('2', 'Room set aside', '2027-01-23', false)`);
  });

  const input = (over: Partial<AddInput> = {}): AddInput => ({ title: " Nursery blankets ", places: [{ placeId: id("Stage"), days: ["2027-01-10"] }], notes: "", audience: "", eventId: "", ...over });
  const add = async (over: Partial<AddInput> = {}) => {
    const result = await addToPlan(lead, input(over), NOW);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    return result.data.id;
  };
  const count = async (table: string) => Number((await ownerDb().execute<{ n: string }>(sql`SELECT count(*) AS n FROM ${sql.identifier(table)}`)).rows[0]!.n);

  it("needs only what it is and where it goes, and makes no request", async () => {
    const item = await add({ places: [{ placeId: id("Stage"), days: ["2026-12-27", "2027-01-10"] }, { placeId: id("Lobby slides"), days: ["2026-12-27"] }] });
    expect((await getItem(lead, item, NOW))!).toMatchObject({
      item: { title: "Nursery blankets", level: null, eventDate: null, ongoingStart: null, ownerId: lead.userId, notes: "" },
      event: null,
      missed: [],
      askedBy: null,
      itemPlaces: [{ ownerId: lead.userId, state: "to_do", days: [{ day: "2026-12-27", byHand: true }, { day: "2027-01-10", byHand: true }] }, { days: [{ day: "2026-12-27" }] }],
    });
    expect([await count("communication_request"), await count("communication_job")]).toEqual([0, 0]);
    expect((await auditEvents()).filter((e) => e.action === "communication_item.added_directly").length).toBe(1);
    // Everything that reads the plan copes with it.
    for (const who of [lead, sam]) expect(channelsOf(await getPlan(who, undefined, 1, NOW)).find((c) => c.name === "Stage")!.lines.map((l) => l.title)).toEqual(["Nursery blankets"]);
    expect((await getToDo(lead, NOW)).places.map((p) => p.title)).toEqual(["Nursery blankets", "Nursery blankets"]);
    const calendar = await getCalendar(lead, undefined, 6, NOW);
    expect(calendar.plan.rows).toHaveLength(3);
    expect(calendar.happening.map((h) => h.title)).toEqual(["Parent night"]);
    expect((await getItem(sam, item, NOW))!).toMatchObject({ item: { notes: null }, eventChoices: [] });
  });

  it("says what is missing, and keeps nothing", async () => {
    const stage = id("Stage");
    const off = (await getPlan(lead, undefined, 1, NOW)).places.find((p) => !p.inUse)!.id;
    for (const [over, field] of [
      [{ title: " " }, "title"],
      [{ title: "x".repeat(81) }, "title"],
      [{ places: [] }, "places"],
      [{ places: [{ placeId: off, days: ["2027-01-10"] }] }, "places"],
      [{ places: [{ placeId: stage, days: ["2027-01-10"] }, { placeId: stage, days: ["2027-01-17"] }] }, "places"],
      [{ places: [{ placeId: stage, days: [] }] }, stage],
      [{ places: [{ placeId: stage, days: [""] }] }, stage],
      [{ places: [{ placeId: stage, days: ["2026-12-23"] }] }, stage],
      [{ places: [{ placeId: stage, days: ["2027-01-10", "2027-01-10"] }] }, stage],
      [{ eventId: "9" }, "eventId"],
      // What is not published there is not offered, and its name is not given away.
      [{ eventId: "2" }, "eventId"],
      [{ audience: "x".repeat(121) }, "audience"],
      [{ notes: "x".repeat(2001) }, "notes"],
    ] as const) {
      expect(await addToPlan(lead, input(over as unknown as Partial<AddInput>), NOW), JSON.stringify(over).slice(0, 80)).toMatchObject({ ok: false, error: { fields: { [field]: expect.any(String) } } });
    }
    expect(await addToPlan(sam, input(), NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await count("communication_item")).toBe(0);
  });

  it("can be for an event, which then has a plan and is still told once by its own name", async () => {
    expect((await getPlan(lead, undefined, 1, NOW)).eventChoices).toEqual([{ id: "1", name: "Parent night", day: "2027-01-22" }]);
    expect((await getPlan(sam, undefined, 1, NOW)).eventChoices).toEqual([]);
    const first = await add({ title: "Bring a snack", eventId: "1" });
    await add({ title: "Helpers needed", eventId: "1" });
    expect((await getItem(sam, first, NOW))!).toMatchObject({ item: { eventDate: "2027-01-22" }, event: { name: "Parent night" } });
    expect((await getCalendar(lead, undefined, 6, NOW)).happening).toEqual([{ key: "1", href: null, title: "Parent night", day: "2027-01-22", state: "on" }]);
  });

  it("is changed without a level or a date, and its days stay", async () => {
    const item = await add({ eventId: "1" });
    const before = (await getItem(lead, item, NOW))!;
    const change = { title: "Baby blankets", level: 3, when: "event" as const, eventDate: "2027-02-01", eventTime: "", startDate: "", weeks: "", ownerId: sam.userId, audience: "Everyone", notes: "Gently used is fine", eventId: "" };
    expect(await updateItem(lead, item, change, { version: before.item.version, moveDays: true }, NOW)).toMatchObject({ ok: true });
    const after = (await getItem(lead, item, NOW))!;
    expect(after).toMatchObject({ item: { title: "Baby blankets", level: null, eventDate: null, ownerId: sam.userId, notes: "Gently used is fine" }, event: null });
    expect(after.itemPlaces).toEqual(before.itemPlaces);
    expect(await updateItem(lead, item, change, { version: before.item.version, moveDays: false }, NOW)).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it("starts a design later with what was already said", async () => {
    const item = await add({ notes: "Bring a blanket by February 14.", audience: "Everyone" });
    const made = await addDesignToItem(lead, item, NOW);
    if (!made.ok) throw new Error(made.error.message);
    expect(JSON.stringify(await getBrief(lead, made.data.id, NOW))).toContain("Bring a blanket by February 14.");
  });
});
