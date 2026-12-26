import { describe, expect, it } from "vitest";
import { inRange, rangeWords, tripRange } from "@/data/receipts/periods";

const none = { from: "", to: "" };

describe("the Mileage list's periods", () => {
  it("covers whole months and years, across a new year and a leap February", () => {
    expect(tripRange("this_month", "2026-12-24", none)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(tripRange("last_month", "2027-01-05", none)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(tripRange("last_month", "2028-03-31", none)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(tripRange("last_year", "2027-01-05", none)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(tripRange("all", "2026-12-24", none)).toEqual(none);
    expect(inRange("2026-12-31", tripRange("this_month", "2026-12-24", none))).toBe(true);
    expect(inRange("2026-11-30", tripRange("this_month", "2026-12-24", none))).toBe(false);
  });

  it("reads a range as the old app did", () => {
    expect(rangeWords({ from: "2026-12-01", to: "2026-12-31" }, "2026-12-24")).toBe("Dec 1 – 24");
    expect(rangeWords({ from: "2025-12-01", to: "2025-12-31" }, "2026-12-24")).toBe("Dec 1 – 31, 2025");
    expect(rangeWords(none, "2026-12-24", ["2026-02-03", "2025-11-09"])).toBe("Nov 9, 2025 – Feb 3");
    expect(rangeWords(none, "2026-12-24")).toBe("");
  });
});
