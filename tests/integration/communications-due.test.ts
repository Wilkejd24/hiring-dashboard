// Story 22.2: when something is late, and the words for what is due.
import { describe, expect, it } from "vitest";
import { dueOf, dueWords, nextAhead, placeChip } from "@/data/communications/due";

const TODAY = "2026-12-30"; // a Wednesday
const words = (days: string[]) => dueWords(dueOf(nextAhead(days, TODAY), TODAY), TODAY);

describe("when something is due", () => {
  it("is late only once its day has passed", () => {
    expect(words(["2026-12-29"])).toBe("Late");
    expect(words(["2026-12-30"])).toBe("Due today");
    expect(words(["2026-12-31"])).toBe("Due Thursday");
    expect(words(["2027-01-01"])).toBe("Due Friday");
    expect(words(["2027-01-02"])).toBe("To do");
  });

  it("goes by the next day still ahead on a place with several", () => {
    expect(words(["2026-12-20", "2027-01-10", "2026-12-27"])).toBe("To do");
    expect(words(["2026-12-20", "2027-01-01"])).toBe("Due Friday");
    expect(words(["2026-12-20", "2026-12-27"])).toBe("Late");
  });

  it("says Ready whatever the day", () => {
    expect(placeChip("ready", { kind: "late" }, TODAY)).toEqual({ words: "Ready", tone: "success" });
    expect(placeChip("to_do", { kind: "soon", day: TODAY }, TODAY)).toEqual({ words: "Due today", tone: "warning" });
    expect(placeChip("to_do", { kind: "later" }, TODAY)).toEqual({ words: "To do", tone: "neutral" });
  });
});
