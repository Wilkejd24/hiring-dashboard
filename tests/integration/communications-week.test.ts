// Story 22.10: This week by channel, soonest first. Every name and event is made up.
import { describe, expect, it } from "vitest";
import { channelsOf, type PlanRow } from "@/app/(staff)/communications/week";
import { partOf } from "@/data/communications/parts";
import type { PlaceRule } from "@/data/communications/model";

const TODAY = "2027-01-07"; // A Thursday.
const place = (id: string, name: string, columnName: string, weekday: number | null, spots: number | null = 10): PlaceRule => ({ id, name, columnName, icon: "mic", weekday, spots, position: 1, inUse: true, firstOnly: false, insteadOf: null, weeks: {} });
const PLACES = [place("stage", "Stage", "Stage", 0, 1), place("top", "Friday email, featured", "Friday email", 5, 1), place("next", "Friday email, coming up", "Friday email", 5, 2), place("pre", "Pre-service slides", "Slides", 0), place("lobby", "Lobby slides", "Slides", 0), place("social", "Social", "Social", 4, null)];
const row = (placeId: string, item: string, day: string, over: Partial<PlanRow> = {}): PlanRow => ({ dateId: `${placeId}-${item}-${day}`, day, itemId: item, title: item, eventDate: null, itemOwnerId: "a", itemPlaceId: `${placeId}-${item}`, placeId, ownerId: "a", owner: "Avery Stone", state: "to_do", detail: "", version: 2, due: { kind: "later" }, design: null, mine: false, ...over });
const week = (rows: PlanRow[], over = {}) => channelsOf({ today: TODAY, weeks: ["2027-01-04"], places: PLACES, rows, overdue: [], canManage: true, ...over });
const names = (rows: PlanRow[], over = {}) => week(rows, over).map((c) => c.name);

const FRI = "2027-01-08";
const SUN = "2027-01-10";
const TUE = "2027-01-05";

describe("the week by channel", () => {
  it("puts the channel that goes out next first, and empty ones last with their usual day", () => {
    const found = week([row("stage", "Retreat", SUN), row("top", "Retreat", FRI), row("social", "Supper", "2027-01-09")]);
    expect(found.map((c) => [c.name, c.day, c.lines.length])).toEqual([["Friday email", FRI, 1], ["Social", "2027-01-09", 1], ["Stage", SUN, 1], ["Slides", SUN, 0]]);
  });

  it("puts late first, also from weeks before, and what has gone out below what is to come", () => {
    const late = row("social", "Retreat", TUE, { due: { kind: "late" } });
    const out = row("top", "Supper", "2027-01-04", { state: "ready" });
    const rows = [row("stage", "Retreat", SUN), out, row("social", "Supper", "2027-01-09"), late];
    expect(names(rows)).toEqual(["Social", "Stage", "Friday email", "Slides"]);
    const social = week(rows)[0]!;
    expect(social).toMatchObject({ day: null, lines: [{ title: "Retreat", chip: { words: "2 days late", tone: "danger" } }, { title: "Supper", chip: null }] });

    const older = { itemPlaceId: "stage-Old", itemId: "Old", title: "Old", placeId: "stage", placeName: "Stage", icon: "mic" as const, detail: "", version: 1, ownerId: "a", owner: "Avery Stone", days: ["2026-12-27"], day: "2026-12-27", due: { kind: "late" as const }, design: null };
    expect(week([], { overdue: [older] })[0]).toMatchObject({ name: "Stage", day: "2026-12-27", lines: [{ title: "Old", chip: { words: "11 days late" } }], over: [] });
    // Once: this week's own late thing is in the older list too.
    expect(week([late], { overdue: [{ ...older, itemPlaceId: late.itemPlaceId, placeId: "social" }] })[0]!.lines).toHaveLength(1);
    // Another week shows only its own.
    expect(week([], { weeks: ["2027-01-11"], overdue: [older] }).every((c) => c.lines.length === 0)).toBe(true);
  });

  it("keeps what was not ready on its day above what has gone out, when it has more days ahead", () => {
    expect(week([row("social", "Done", TUE, { state: "ready" }), row("social", "Open", TUE)])[0]!.lines.map((l) => l.title)).toEqual(["Open", "Done"]);
  });

  it("shares a line between places only when they say the same", () => {
    const slides = (over: Partial<PlanRow> = {}) => week([row("pre", "Retreat", SUN), row("lobby", "Retreat", SUN, over)]).find((c) => c.name === "Slides")!.lines;
    expect(slides()).toMatchObject([{ where: "Pre-service and lobby", places: [{ id: "pre-Retreat", version: 2 }, { id: "lobby-Retreat", version: 2 }], ready: false, owner: "Avery" }]);
    expect(slides({ state: "ready" }).map((l) => [l.where, l.ready])).toEqual([["Pre-service", false], ["Lobby", true]]);
    expect(slides({ ownerId: "b", owner: "Riley Moss" }).map((l) => l.owner)).toEqual(["Avery", "Riley"]);
    expect(slides({ detail: "Two slides" })[0]!.where).toBe("Pre-service and lobby · Two slides");
  });

  it("says where the design is", () => {
    const chip = (state: "to_send" | "with_design" | "done", late = false) => week([row("stage", "Retreat", SUN, { design: { state, late } })])[0]!.lines[0]!.chip?.words;
    expect([chip("to_send"), chip("with_design"), chip("with_design", true), chip("done")]).toEqual(["Waiting for the design", "Waiting for the design", "Design late", undefined]);
  });

  it("says in words when a place has too much, while something can still move", () => {
    const stage = [row("stage", "Retreat", SUN), row("stage", "Supper", SUN)];
    expect(week(stage)[0]!.over).toMatchObject([{ words: "There is room for one, and two are planned.", rows: [{}, {}] }]);
    expect(week(stage, { canManage: false })[0]!.over).toEqual([]);
    expect(week(stage.map((r) => ({ ...r, day: "2027-01-04" })))[0]!.over).toEqual([]);
    const top = week([row("top", "Retreat", FRI), row("top", "Supper", FRI), row("next", "Third", FRI)])[0]!;
    expect(top.over.map((o) => o.words)).toEqual(["Friday email, featured: there is room for one, and two are planned."]);
  });

  it("shows someone who only reads what is still to come", () => {
    const rows = [row("social", "Retreat", TUE, { due: { kind: "late" } }), row("stage", "Retreat", SUN)];
    expect(week(rows, { canManage: false }).map((c) => [c.name, c.lines.length, c.gone])).toEqual([["Stage", 1, false], ["Friday email", 0, false], ["Slides", 0, false], ["Social", 0, true]]);
  });

  it("names the part of a channel", () => {
    expect([partOf("Stage", "Stage"), partOf("Friday email, featured", "Friday email"), partOf("Lobby slides", "Slides"), partOf("Bulletin", "Print")]).toEqual(["", "Featured", "Lobby", "Bulletin"]);
  });
});
