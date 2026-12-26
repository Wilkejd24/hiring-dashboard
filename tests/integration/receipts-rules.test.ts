// Story 21.1: the pure rules brought over from the old receipt app, with its tests. Every account is made up.
import { describe, expect, it } from "vitest";
import { parseChart } from "@/data/receipts/chart-parse";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { effectiveMilesX100, formatMiles, formatRate, parseMilesX100, parseRateX10000, rangesOverlap, rateForDate, rateReminder, summarizeTrips, tripCents } from "@/data/receipts/mileage";
import { centsToInput, formatCents, parseCents } from "@/data/receipts/money";
import { defaultName, normalizeVendor } from "@/data/receipts/vendor";

const SAMPLE = `Assets,,
1000,,General Checking - Sample Bank
,,
Expenses,,
,,
5000,,Personnel
5050.1,,Office Paid Vacation time
5082,,"Director of Volunteers, Projects & Special Salary "
,,
5600,,Hospitality & Welcome Expense
5603,,Hospitality Events
5720,,Summer week - all expenses
5720,,Summer Week
`;

describe("chart parsing", () => {
  const r = parseChart(SAMPLE);

  it("keeps decimal numbers as text and trims names", () => {
    expect(r.accounts.find((a) => a.number === "5050.1")?.name).toBe("Office Paid Vacation time");
  });

  it("handles quoted commas", () => {
    expect(r.accounts.find((a) => a.number === "5082")?.name).toBe("Director of Volunteers, Projects & Special Salary");
  });

  it("treats number-less single-cell lines as headings, not accounts", () => {
    expect(r.headings).toEqual(["Assets", "Expenses"]);
    expect(r.accounts.some((a) => a.name === "Assets")).toBe(false);
  });

  it("groups expense accounts under their round parent", () => {
    expect(r.accounts.find((a) => a.number === "5050.1")?.group).toBe("5000 Personnel");
    expect(r.accounts.find((a) => a.number === "5603")?.group).toBe("5600 Hospitality & Welcome Expense");
    expect(r.accounts.find((a) => a.number === "1000")?.group).toBe("Assets");
  });

  it("keeps the first duplicate and reports the rest", () => {
    expect(r.accounts.filter((a) => a.number === "5720")).toHaveLength(1);
    expect(r.duplicates).toEqual([{ number: "5720", kept: "Summer week - all expenses", skipped: "Summer Week" }]);
  });

  it("keeps a comma inside a pasted name", () => {
    expect(parseChart("6120 - Hospitality, Events\n6130 Youth, Kids,,\n").accounts.map((a) => [a.number, a.name])).toEqual([
      ["6120", "Hospitality, Events"],
      ["6130", "Youth, Kids"],
    ]);
  });

  it("parses pasted lists in several shapes", () => {
    const p = parseChart("6120 - Hospitality\n6130: Missions\n6140 Youth\n6150\tKids\nAccount Number,Name\n");
    expect(p.accounts.map((a) => [a.number, a.name])).toEqual([["6120", "Hospitality"], ["6130", "Missions"], ["6140", "Youth"], ["6150", "Kids"]]);
  });
});

describe("chart year", () => {
  it("uses the exact year, else the closest earlier, else the earliest later", () => {
    expect(pickChartYear([2026, 2027], 2027)).toBe(2027);
    expect(pickChartYear([2026, 2027], 2026)).toBe(2026);
    expect(pickChartYear([2026], 2027)).toBe(2026);
    expect(pickChartYear([2026, 2028], 2027)).toBe(2026);
    expect(pickChartYear([2026, 2027], 2024)).toBe(2026);
    expect(pickChartYear([], 2026)).toBeNull();
    expect(pickChartYear([0, 2026], 2025)).toBe(2026);
  });

  it("reads the year from a date, else the church's year today", () => {
    expect(yearOfDate("2027-03-04")).toBe(2027);
    expect(yearOfDate("", new Date("2030-06-01T12:00:00Z"))).toBe(2030);
    // 31 December in the evening at the church is already 1 January in UTC.
    expect(yearOfDate("garbage", new Date("2030-01-01T01:00:00Z"))).toBe(2029);
  });
});

describe("money and vendors", () => {
  it("reads amounts to whole cents and writes them back", () => {
    expect(parseCents("$1,234.5")).toBe(123450);
    expect(parseCents("-14.27")).toBe(-1427);
    expect(parseCents(14.27)).toBe(1427);
    for (const bad of ["", null, undefined, "abc", "1.2.3"]) expect(parseCents(bad)).toBeNull();
    expect(formatCents(-123405)).toBe("-$1,234.05");
    expect(formatCents(null)).toBe("");
    expect(centsToInput(1427)).toBe("14.27");
  });

  it("makes vendor names comparable", () => {
    expect(normalizeVendor("SAMPLE COFFEE #2231 SPRINGFIELD IL")).toBe("sample coffee");
    expect(normalizeVendor("Corner-Market 3344")).toBe("corner market");
    expect(normalizeVendor("The Paper Company, Inc.")).toBe("paper");
    expect(defaultName("  ", "Corner Market")).toBe("Corner Market");
    expect(defaultName("Supplies", "Corner Market")).toBe("Supplies");
  });
});

describe("miles, rates and trip totals", () => {
  it("parses miles to hundredths and rejects junk", () => {
    expect(parseMilesX100("12.4")).toBe(1240);
    expect(parseMilesX100("1,200")).toBe(120000);
    for (const bad of ["0", "abc", "-3"]) expect(parseMilesX100(bad)).toBeNull();
    expect(formatMiles(1240)).toBe("12.4");
    expect(effectiveMilesX100({ miles: 1240, roundTrip: true })).toBe(2480);
  });

  it("parses rates to ten-thousandths, up to 4 decimals", () => {
    expect(parseRateX10000("0.70")).toBe(7000);
    expect(parseRateX10000("$0.655")).toBe(6550);
    expect(parseRateX10000(".67")).toBe(6700);
    for (const bad of ["0.12345", "0", "70"]) expect(parseRateX10000(bad)).toBeNull();
    expect(formatRate(7000)).toBe("0.70");
    expect(formatRate(6550)).toBe("0.655");
    expect(formatRate(6725)).toBe("0.6725");
  });

  it("picks the rate for a date and detects overlaps, open ends included", () => {
    const rates = [
      { id: "a", startsOn: "2026-01-01", endsOn: "2026-06-30", rate: 7000 },
      { id: "b", startsOn: "2026-07-01", endsOn: null, rate: 7250 },
    ];
    expect(rateForDate(rates, "2026-06-30")?.id).toBe("a");
    expect(rateForDate(rates, "2027-03-01")?.id).toBe("b");
    expect(rateForDate(rates, "2025-12-31")).toBeNull();
    expect(rangesOverlap({ from: "2026-06-01", to: null }, { from: "2026-01-01", to: null })).toBe(true);
    expect(rangesOverlap({ from: "2025-01-01", to: "2025-12-31" }, { from: "2026-01-01", to: null })).toBe(false);
    expect(rangesOverlap({ from: "2025-12-31", to: "2026-02-01" }, { from: "2026-01-01", to: null })).toBe(true);
  });

  it("rounds once, on the total, where rounding each trip gives another total", () => {
    const t = { totalMilesX100: 50, rate: 6700 }; // 33.5 cents each
    expect(summarizeTrips([t, t, t])).toMatchObject({ cents: 101, totalMilesX100: 150, trips: 3 });
    expect([t, t, t].reduce((sum, x) => sum + Math.round(tripCents(x)!), 0)).toBe(102);
  });

  it("leaves trips with no rate out of the amount but counts them", () => {
    expect(summarizeTrips([{ totalMilesX100: 1000, rate: 7000 }, { totalMilesX100: 500, rate: null }])).toMatchObject({ cents: 700, unrated: 1, totalMilesX100: 1500, trips: 2 });
  });
});

describe("the reminder to check the rate", () => {
  it("asks when never checked or past the chosen schedule, and stays quiet otherwise", () => {
    expect(rateReminder(null, true, "2026-07-01")).toMatchObject({ due: true, daysSince: null });
    expect(rateReminder("2026-06-10", true, "2026-07-01")).toMatchObject({ due: false, daysSince: 21 });
    expect(rateReminder("2026-06-01", true, "2026-07-01")).toMatchObject({ due: true });
    expect(rateReminder("2026-06-01", true, "2026-07-01", 3)).toMatchObject({ due: false });
    expect(rateReminder("2026-04-01", true, "2026-07-01", 3)).toMatchObject({ due: true });
    expect(rateReminder("2026-01-31", true, "2026-02-27", 1)).toMatchObject({ due: false });
    expect(rateReminder("2026-03-01", true, "2026-08-31", 6)).toMatchObject({ due: false });
    expect(rateReminder("2026-03-01", true, "2026-09-01", 6)).toMatchObject({ due: true });
    expect(rateReminder(null, false, "2026-07-01").due).toBe(false);
  });

  it("asks again every December and January until checked since 1 December", () => {
    expect(rateReminder("2026-11-20", true, "2026-12-03")).toMatchObject({ due: true, newYear: true });
    expect(rateReminder("2026-12-03", true, "2026-12-20")).toMatchObject({ due: false, newYear: false });
    expect(rateReminder("2026-11-30", true, "2027-01-10")).toMatchObject({ due: true, newYear: true });
    expect(rateReminder("2026-12-15", true, "2027-01-10")).toMatchObject({ due: false });
    expect(rateReminder("2026-11-20", true, "2027-02-01")).toMatchObject({ due: true, newYear: false });
  });
});
