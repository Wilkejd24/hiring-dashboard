// Story 22.1: from a date, a level and today to each place's days. Pure; no database.
import { describe, expect, it } from "vitest";
import { mergeDates, missedNotes, planDates } from "@/data/communications/dates";
import { addDays, listDays, weekdayOf, weekLabel, weekStart } from "@/data/communications/days";
import type { Level, PlaceRule } from "@/data/communications/model";

const place = (id: string, weekday: number | null, weeks: Partial<Record<Level, number>>, extra: Partial<PlaceRule> = {}): PlaceRule => ({
  id,
  name: id,
  columnName: id,
  icon: "globe",
  weekday,
  spots: 1,
  position: 0,
  inUse: true,
  firstOnly: false,
  insteadOf: null,
  weeks,
  ...extra,
});

const stage = place("stage", 0, { 1: 3, 2: 2 });
const upcoming = place("upcoming", 5, { 1: 4, 2: 3 });
const featured = place("featured", 5, { 1: 1 }, { firstOnly: true, insteadOf: "upcoming" });
const slides = place("slides", 0, { 1: 6 });
const print = place("print", null, {});
const all = [stage, featured, upcoming, slides, print];

const days = (planned: ReturnType<typeof planDates>, id: string) => planned.find((p) => p.placeId === id)?.days ?? [];
const event = (date: string) => ({ kind: "event" as const, date });

describe("planDates", () => {
  it("takes the last days before the event, across a year change", () => {
    const planned = planDates(all, event("2027-01-11"), 1, "2026-10-01");
    expect(days(planned, "stage")).toEqual(["2026-12-27", "2027-01-03", "2027-01-10"]);
    expect(days(planned, "slides")).toEqual(["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27", "2027-01-03", "2027-01-10"]);
    expect(planned.every((p) => p.missed === 0)).toBe(true);
    expect(days(planned, "print")).toEqual([]);
  });

  it("never counts the event's own day, on a Sunday or a Friday", () => {
    // 2027-01-10 is a Sunday, 2027-01-08 a Friday.
    expect(days(planDates([stage], event("2027-01-10"), 2, "2026-12-01"), "stage")).toEqual(["2026-12-27", "2027-01-03"]);
    expect(days(planDates([upcoming], event("2027-01-08"), 2, "2026-12-01"), "upcoming")).toEqual(["2026-12-18", "2026-12-25", "2027-01-01"]);
  });

  it("puts the featured email on the first Friday of the promotion, and not in coming up that week", () => {
    const planned = planDates(all, event("2027-01-11"), 1, "2026-10-01");
    // The promotion is as long as the longest place: six weeks, for the slides.
    expect(days(planned, "featured")).toEqual(["2026-12-04"]);
    expect(days(planned, "upcoming")).toEqual(["2026-12-18", "2026-12-25", "2027-01-01", "2027-01-08"]);
    // With that Friday past, it takes the next one, and coming up leaves it.
    const late = planDates(all, event("2027-01-11"), 1, "2026-12-24");
    expect(days(late, "featured")).toEqual(["2026-12-25"]);
    expect(days(late, "upcoming")).toEqual(["2027-01-01", "2027-01-08"]);
    expect(late.find((p) => p.placeId === "featured")!.missed).toBe(0);
  });

  it("leaves past days out and says what no longer fits; today still counts", () => {
    const planned = planDates([stage], event("2027-01-11"), 1, "2027-01-03");
    expect(days(planned, "stage")).toEqual(["2027-01-03", "2027-01-10"]);
    expect(planned[0].missed).toBe(1);
    expect(missedNotes([stage], planned)).toEqual(["stage: 2 of 3 Sundays fit (January 3 and 10); the rest had passed."]);
  });

  it("with an event tomorrow, says there is no day left", () => {
    // 2026-12-25 is a Friday, and tomorrow.
    const planned = planDates([stage, upcoming], event("2026-12-25"), 1, "2026-12-24");
    expect(days(planned, "stage")).toEqual([]);
    expect(missedNotes([stage, upcoming], planned)).toEqual(["stage: there is no Sunday left for it.", "upcoming: there is no Friday left for it."]);
  });

  it("is not moved by daylight saving or a leap day", () => {
    // US clocks change on 2027-03-14 and 2027-11-07; 2028-02-29 is a leap day.
    expect(days(planDates([stage], event("2027-03-22"), 1, "2027-01-01"), "stage")).toEqual(["2027-03-07", "2027-03-14", "2027-03-21"]);
    expect(days(planDates([stage], event("2027-11-15"), 1, "2027-01-01"), "stage")).toEqual(["2027-10-31", "2027-11-07", "2027-11-14"]);
    const tuesday = place("tuesday", 2, { 1: 2 });
    expect(days(planDates([tuesday], event("2028-03-01"), 1, "2028-01-01"), "tuesday")).toEqual(["2028-02-22", "2028-02-29"]);
  });

  it("gives something ongoing each place for the number of weeks, the featured email once", () => {
    const planned = planDates(all, { kind: "ongoing", start: "2026-12-30", weeks: 3 }, 1, "2026-12-24");
    expect(days(planned, "stage")).toEqual(["2027-01-03", "2027-01-10", "2027-01-17"]);
    expect(days(planned, "featured")).toEqual(["2027-01-01"]);
    expect(days(planned, "upcoming")).toEqual(["2027-01-08", "2027-01-15"]);
    expect(days(planned, "slides")).toHaveLength(3);
  });

  it("leaves out places not in use and levels with no rule", () => {
    expect(planDates([{ ...stage, inUse: false }], event("2027-01-11"), 1, "2026-12-01")).toEqual([]);
    expect(planDates([stage], event("2027-01-11"), 4, "2026-12-01")).toEqual([]);
  });
});

describe("mergeDates", () => {
  const auto = (day: string) => ({ day, byHand: false });
  const hand = (day: string) => ({ day, byHand: true });

  it("keeps days set by hand, which take the place of the earliest new ones", () => {
    const merged = mergeDates([{ placeId: "stage", days: [hand("2026-12-27"), auto("2027-01-10")] }], [{ placeId: "stage", days: ["2027-02-07", "2027-02-14"], missed: 0 }]);
    expect(merged.places).toEqual([{ placeId: "stage", days: [hand("2026-12-27"), auto("2027-02-14")] }]);
    expect(merged.kept).toEqual([{ placeId: "stage", days: ["2026-12-27"] }]);
  });

  it("drops a place the level no longer uses, unless a person set its day", () => {
    const merged = mergeDates(
      [
        { placeId: "a", days: [auto("2027-01-03")] },
        { placeId: "print", days: [hand("2027-01-05")] },
      ],
      [],
    );
    expect(merged.places).toEqual([{ placeId: "print", days: [hand("2027-01-05")] }]);
  });
});

describe("days", () => {
  it("runs weeks from Monday to Sunday", () => {
    for (let i = 0; i < 7; i++) expect(weekStart(addDays("2026-12-21", i))).toBe("2026-12-21");
    expect(weekdayOf("2026-12-27")).toBe(0);
    expect(weekLabel("2026-12-28")).toBe("Dec 28 – Jan 3");
    expect(weekLabel("2027-01-04")).toBe("Jan 4 – 10");
    expect(listDays(["2027-01-03", "2026-12-27", "2027-01-10"])).toBe("December 27, January 3 and 10");
  });
});
