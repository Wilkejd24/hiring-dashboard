// Story 22.8: what is still to make. Every name and event is made up.
import { describe, expect, it } from "vitest";
import type { DesignStep } from "@/data/communications/design";
import { dayWords, isAway, toMake } from "@/data/communications/next";

const TODAY = "2026-12-24";
const step = (over: Partial<DesignStep> = {}): DesignStep => ({ state: "to_send", late: false, day: "2027-02-05", sentOn: null, facts: null, ...over });
const job = (id: string, over = {}) => ({ id, requestId: `r-${id}`, itemId: null as string | null, kind: "design" as const, what: `Job ${id}`, ownerId: "b", owner: "Riley", dueOn: "2027-02-12" as string | null, step: step() as DesignStep | null, ...over });

describe("what is still to make", () => {
  it("is soonest first, what has no day last, without what is with the design team until something is wrong", () => {
    const away = job("away", { step: step({ state: "with_design" }) });
    const wrong = job("wrong", { step: step({ state: "with_design", facts: "wrong", day: "2027-02-20" }) });
    const rows = toMake([job("none", { kind: "video", dueOn: null, step: null }), away, wrong, job("d"), job("signup", { kind: "signup", dueOn: "2027-01-02", step: null })]);
    expect(rows.map((r) => [r.key, r.day, r.what])).toEqual([
      ["signup", "2027-01-02", "Make the sign-up"],
      ["d", "2027-02-05", "Send the design"],
      ["wrong", "2027-02-20", "Something is wrong on the draft"],
      ["none", null, "Make the video"],
    ]);
    expect(rows[0]).toMatchObject({ href: "/communications/requests/r-signup", owner: "Riley" });
    expect([away, wrong, job("x")].map(isAway)).toEqual([true, false, false]);
    expect(toMake([])).toEqual([]);
  });

  it("says a day the way a person would", () => {
    expect(["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-26", "2026-12-30", "2026-12-31", null].map((d) => Object.values(dayWords(d, TODAY)))).toEqual([
      ["3 days late", "danger"], ["1 day late", "danger"], ["Today", "warning"], ["Saturday", "warning"], ["Wednesday", "neutral"], ["December 31", "neutral"], ["No day set", "neutral"],
    ]);
  });
});
