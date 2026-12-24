// Story 22.8: what to do next, over requests and the plan. Every name and event is made up.
import { describe, expect, it } from "vitest";
import type { DesignStep } from "@/src/communications/design";
import { dayWords, isAway, nextToDo } from "@/src/communications/next";
import type { PlaceJob } from "@/src/communications/work";

const TODAY = "2026-12-24";
const place = (id: string, itemId: string, day: string, over: Partial<PlaceJob> = {}): PlaceJob => ({ itemPlaceId: id, itemId, title: `Item ${itemId}`, placeName: "Social", icon: "share", detail: "", version: 3, ownerId: "a", owner: "Avery", days: [day], day, due: { kind: "later" }, design: null, ...over });
const step = (over: Partial<DesignStep> = {}): DesignStep => ({ state: "to_send", late: false, day: "2027-02-05", sentOn: null, facts: null, ...over });
const job = (id: string, over = {}) => ({ id, requestId: `r-${id}`, itemId: null as string | null, kind: "design" as const, what: `Job ${id}`, ownerId: "b", owner: "Riley", dueOn: "2027-02-12" as string | null, step: step() as DesignStep | null, ...over });
const short = (rows: ReturnType<typeof nextToDo>) => rows.map((r) => [r.key, r.day, r.more]);

describe("what to do next", () => {
  it("lists all that is late or due within a week, and only the next step of anything further off", () => {
    const places = [place("late", "one", "2026-12-21"), place("week", "one", "2026-12-31"), place("far", "one", "2027-01-01"), place("p2", "two", "2027-02-01"), place("p1", "two", "2027-01-15")];
    expect(short(nextToDo(places, [], TODAY))).toEqual([["late", "2026-12-21", 0], ["week", "2026-12-31", 1], ["p1", "2027-01-15", 1]]);
  });

  it("counts a request and its item on the plan as one thing", () => {
    expect(short(nextToDo([place("p", "one", "2027-02-14")], [job("d", { itemId: "one" })], TODAY))).toEqual([["d", "2027-02-05", 1]]);
  });

  it("puts what has no day last, and leaves out what is with the design team until something is wrong", () => {
    const away = job("away", { step: step({ state: "with_design" }) });
    const wrong = job("wrong", { step: step({ state: "with_design", facts: "wrong" }) });
    const rows = nextToDo([], [job("none", { kind: "video", dueOn: null, step: null }), away, wrong], TODAY);
    expect(rows.map((r) => [r.key, r.what])).toEqual([["wrong", "Something is wrong on the draft"], ["none", "Make the video"]]);
    expect([away, wrong, job("x")].map(isAway)).toEqual([true, false, false]);
  });

  it("leads to the place it is done, and says when a place waits for the design", () => {
    const [p, d] = nextToDo([place("p", "one", "2026-12-25", { detail: "Two posts", design: { state: "with_design", late: false } })], [job("d")], TODAY);
    expect(p).toMatchObject({ href: "/communications/one", what: "Social · Two posts · waits for the design", place: { id: "p", version: 3 } });
    expect(d).toMatchObject({ href: "/communications/requests/r-d", what: "Send the design", place: null });
    expect(nextToDo([], [], TODAY)).toEqual([]);
  });

  it("says a day the way a person would", () => {
    expect(["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-26", "2026-12-30", "2026-12-31", null].map((d) => Object.values(dayWords(d, TODAY)))).toEqual([
      ["3 days late", "danger"], ["1 day late", "danger"], ["Today", "warning"], ["Saturday", "warning"], ["Wednesday", "neutral"], ["December 31", "neutral"], ["No day set", "neutral"],
    ]);
  });
});
