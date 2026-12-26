// Story 22.5: how early to ask, and by when something is made. Pure.
import { describe, expect, it } from "vitest";
import { cleanDeadlines, DEFAULT_DEADLINES, readDeadlines, tooShort, type Deadlines } from "@/data/communications/deadlines";
import * as asked from "@/data/communications/request";
import { blankAnswers, easter, readAnswers, type Answers, type JobKind, type Need } from "@/data/communications/request";

// By the first deadlines unless a test says otherwise.
const weeksFor = (need: Need, a: Answers, d: Deadlines = DEFAULT_DEADLINES) => asked.weeksFor(need, a, d);
const noticeFor = (need: Need, a: Answers, on: string | null, today: string, d: Deadlines = DEFAULT_DEADLINES) => asked.noticeFor(need, a, on, today, d);
const tellFrom = (a: Answers, on: string | null, today: string, d: Deadlines = DEFAULT_DEADLINES) => asked.tellFrom(a, on, today, d);
const readyBy = (kind: JobKind, a: Answers, on: string | null, today: string, d: Deadlines = DEFAULT_DEADLINES) => asked.readyBy(kind, a, on, today, d);

const answers = (over: Partial<Answers>): Answers => ({ ...blankAnswers(), ...over });
const TODAY = "2026-10-01";

describe("how early to ask", () => {
  it("is the design team's time and a week, or a week without them", () => {
    const design = (size: string) => weeksFor("design", answers({ text: { size } }));
    expect(["event", "series", "shirts", "booklet", "big"].map(design)).toEqual([2, 3, 2, 5, 6]);
    expect(["short", "long"].map((videoKind) => weeksFor("video", answers({ text: { videoKind } })))).toEqual([3, 5]);
    expect([weeksFor("tell", answers({})), weeksFor("signup", answers({}))]).toEqual([1, 1]);
  });

  it("counts back from when telling starts, not from the event", () => {
    const both = answers({ needs: ["tell", "design"], text: { size: "event", tellFrom: "2026-10-10" } });
    expect(noticeFor("design", both, "2026-11-20", TODAY)).toMatchObject({ needed: "2026-10-10", safe: "2026-10-15", late: true });
    expect(noticeFor("tell", both, "2026-11-20", TODAY)).toMatchObject({ late: false });
    expect(noticeFor("design", answers({ needs: ["design"], text: { size: "event" } }), "2026-11-20", TODAY)).toMatchObject({ needed: "2026-11-20", late: false });
  });

  it("adds a week around the busy seasons, for the design team only", () => {
    const sign = answers({ needs: ["design"], when: "none", text: { size: "event", designBy: "2027-01-04" } });
    expect(noticeFor("design", sign, null, "2026-12-24")).toEqual({ weeks: 2, needed: "2027-01-04", safe: "2027-01-14", season: "the holidays", late: true });
    expect(noticeFor("tell", answers({ needs: ["tell"], text: { tellFrom: "2026-12-31" } }), "2027-01-20", "2026-12-24")).toMatchObject({ season: null, late: false });
    expect(noticeFor("design", sign, null, "2026-12-28")?.season).toBe("the holidays");
    expect(noticeFor("design", { ...sign, text: { ...sign.text, designBy: "2027-05-01" } }, null, "2027-03-10")?.season).toBe("Easter");
    expect(noticeFor("design", { ...sign, text: { ...sign.text, designBy: "2027-09-01" } }, null, "2027-08-01")?.season).toBe("back to school");
    expect([2024, 2025, 2026, 2027].map(easter)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28"]);
  });

  it("says nothing with no day to work from", () => {
    expect(noticeFor("tell", answers({ needs: ["tell"], when: "unsure" }), null, TODAY)).toBeNull();
    expect(readyBy("design", answers({ needs: ["design"], when: "unsure" }), null, TODAY)).toBeNull();
  });

  it("starts telling three weeks before, unless that is too soon to manage", () => {
    expect(tellFrom(answers({}), "2026-11-20", TODAY)).toBe("2026-10-30");
    expect(tellFrom(answers({}), "2026-10-15", TODAY)).toBe("2026-10-08");
    expect(tellFrom(answers({}), "2026-10-04", TODAY)).toBe("2026-10-04");
  });

  it("has things made a few days before they are needed, never in the past", () => {
    const both = answers({ needs: ["tell", "design", "signup"], text: { tellFrom: "2026-10-20" } });
    expect(readyBy("design", both, "2026-11-20", TODAY)).toBe("2026-10-16");
    // Two days before is a Sunday, so the Friday.
    expect(readyBy("signup", both, "2026-11-20", TODAY)).toBe("2026-10-16");
    expect(readyBy("design", both, "2026-11-20", "2026-10-19")).toBe("2026-10-19");
    expect(readyBy("design", answers({ needs: ["design"], when: "none", text: { designBy: "2026-10-20" } }), null, TODAY)).toBe("2026-10-20");
  });
});

describe("deadlines from Settings", () => {
  const set = (weeks: Partial<Deadlines["weeks"]>, seasons: Partial<Deadlines["seasons"]> = {}): Deadlines => ({ ...DEFAULT_DEADLINES, weeks: { ...DEFAULT_DEADLINES.weeks, ...weeks }, seasons: { ...DEFAULT_DEADLINES.seasons, ...seasons } });

  it("uses the church's own weeks for each kind", () => {
    const mine = set({ tell: 2, signup: 3, event: 4, long: 9 });
    expect([weeksFor("tell", answers({}), mine), weeksFor("signup", answers({}), mine), weeksFor("design", answers({}), mine), weeksFor("video", answers({ text: { videoKind: "long" } }), mine)]).toEqual([2, 3, 4, 9]);
    // Telling starts no sooner than it takes, so leaving the day open is never late by itself.
    expect(tellFrom(answers({}), "2026-10-20", TODAY, mine)).toBe("2026-10-15");
    expect(noticeFor("tell", answers({ needs: ["tell"] }), "2026-10-20", TODAY, mine)).toMatchObject({ weeks: 2, late: false });
  });

  it("leaves out a busy season that is turned off, and only that one", () => {
    const sign = answers({ needs: ["design"], when: "none", text: { size: "event", designBy: "2027-01-04" } });
    expect(noticeFor("design", sign, null, "2026-12-24", set({}, { christmas: false }))).toMatchObject({ season: null, safe: "2027-01-07" });
    expect(noticeFor("design", sign, null, "2026-12-24", set({}, { easter: false }))).toMatchObject({ season: "the holidays" });
  });

  it("warns below the design team's own time", () => {
    expect([tooShort("series", 1), tooShort("series", 2), tooShort("long", 4), tooShort("long", 5), tooShort("tell", 1)]).toEqual([true, false, true, false, false]);
  });

  it("takes whole numbers in range and nothing half filled in", () => {
    expect(cleanDeadlines(DEFAULT_DEADLINES)).toEqual(DEFAULT_DEADLINES);
    const odd: unknown[] = [null, {}, set({ tell: 0 }), set({ big: 13 }), set({ event: 1.5 }), { ...DEFAULT_DEADLINES, answerDays: 11 }, { ...DEFAULT_DEADLINES, answerDays: "3" }, { ...DEFAULT_DEADLINES, seasons: { easter: true } }];
    for (const bad of odd) expect(cleanDeadlines(bad)).toBeNull();
    expect(readDeadlines(null)).toEqual(DEFAULT_DEADLINES);
  });
});

it("reads a request from before the form as one to tell people", () => {
  expect(readAnswers({}, "2027-01-01")).toMatchObject({ needs: ["tell"], when: "date" });
  expect(readAnswers({}, null)).toMatchObject({ needs: ["tell"], when: "unsure" });
});
