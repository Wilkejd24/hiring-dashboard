// Story 22.2: design dates across weekends and a new year, too late, and refreshing a brief.
import { describe, expect, it } from "vitest";
import { addWorkdays, backFrom, blankBrief, designDates, fillBrief, refreshable, refreshBrief, touchedBy } from "@/src/communications/design";

describe("design dates", () => {
  it("counts working days only", () => {
    expect(addWorkdays("2027-01-08", 1)).toBe("2027-01-11"); // Friday to Monday
    expect(addWorkdays("2027-01-11", -1)).toBe("2027-01-08");
    expect(addWorkdays("2027-01-10", -1)).toBe("2027-01-08"); // from a Sunday
  });

  it("works back from the first day out, over weekends and a new year", () => {
    expect(backFrom("2027-01-10")).toEqual({ finalOn: "2027-01-08", firstDraftOn: "2027-01-06", sendBy: "2027-01-01" });
    expect(backFrom("2027-01-05")).toEqual({ finalOn: "2027-01-04", firstDraftOn: "2026-12-31", sendBy: "2026-12-28" });
  });

  it("gives the earliest honest dates when it is too late, never one in the past", () => {
    expect(designDates("2027-01-10", "2027-01-01")).toMatchObject({ tooLate: false, sendBy: "2027-01-01" });
    // Saturday: they get it Monday.
    expect(designDates("2027-01-10", "2027-01-02")).toEqual({ tooLate: true, sendBy: "2027-01-04", firstDraftOn: "2027-01-07", finalOn: "2027-01-11" });
    expect(designDates("2026-12-27", "2026-12-24")).toEqual({ tooLate: true, sendBy: "2026-12-24", firstDraftOn: "2026-12-29", finalOn: "2026-12-31" });
  });
});

const item = { title: "Alpha course", audience: "Neighbors", eventDate: "2027-02-05", eventTime: "6:30 pm", ongoingStart: null };
const slides = { icon: "monitor" as const, name: "Lobby slides", detail: "" };
const postcard = { icon: "printer" as const, name: "Print", detail: "150 postcards" };
const dates = backFrom("2027-01-10");

describe("the brief", () => {
  it("is filled from the item and the places that need design", () => {
    expect(fillBrief(item, [slides, postcard], dates)).toEqual({
      title: "Alpha course",
      content: "Alpha course\nFriday, February 5, 6:30 pm\nPrint: 150 postcards",
      firstDraftOn: "2027-01-06",
      finalOn: "2027-01-08",
      sizes: ["1920x1080", "4x6 postcard"],
      bleeds: true,
      audience: "Neighbors",
      fileTypes: [".jpg", ".pdf"],
    });
    expect(fillBrief(item, [slides], dates)).toMatchObject({ bleeds: false, fileTypes: [".jpg"] });
  });

  it("refreshes only what a person has not changed", () => {
    const before = blankBrief(fillBrief(item, [slides], dates));
    const typed = { ...before, title: "Alpha: come and see", description: "Warm colors", bleeds: false };
    const touched = touchedBy(before, typed, []);
    expect(touched.sort()).toEqual(["description", "title"]);
    const fresh = fillBrief({ ...item, title: "Alpha", eventTime: "7 pm" }, [slides, postcard], dates);
    expect(refreshable(typed, touched, fresh).sort()).toEqual(["bleeds", "content", "fileTypes", "sizes"]);
    const after = refreshBrief(typed, touched, fresh);
    expect(after).toMatchObject({ title: "Alpha: come and see", description: "Warm colors", bleeds: true, content: fresh.content });
    expect(refreshable(after, touched, fresh)).toEqual([]);
  });
});
