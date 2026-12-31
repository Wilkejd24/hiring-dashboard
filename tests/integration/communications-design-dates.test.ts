// Stories 22.2 and 22.7: the design team's working days, and a brief from what the asker wrote. Every event is made up.
import { describe, expect, it } from "vitest";
import { addWorkdays, designDates, designNow, fillBrief, touchedBy, waitsForDesign, type DesignStored } from "@/data/communications/design";
import type { DesignKind } from "@/data/communications/design-pieces";
import { blankAnswers, type Answers } from "@/data/communications/request";

const answers = (over: Partial<Answers> = {}): Answers => ({ ...blankAnswers(), needs: ["design"], time: "5:00 PM", place: "Fellowship hall", ...over });
const from = (a: Answers = answers()) => ({ what: "Soup Supper", audience: "Everyone", onDate: "2027-02-21", answers: a });

describe("working days", () => {
  it("skip weekends, and for the design team holidays too", () => {
    expect(addWorkdays("2027-01-08", 1)).toBe("2027-01-11");
    expect(addWorkdays("2027-01-10", -1)).toBe("2027-01-08");
    // Final Tuesday January 5: two days for changes, three for the draft, and nobody works January 1.
    expect(designDates("2027-01-05", "2026-12-01")).toMatchObject({ firstDraftOn: "2026-12-31", sendBy: "2026-12-28", tooLate: false });
    expect(designDates("2027-01-06", "2026-12-01")).toMatchObject({ firstDraftOn: "2027-01-04", sendBy: "2026-12-29" });
    // Thanksgiving and the day after, Memorial Day and Labor Day.
    expect(designDates("2026-12-01", "2026-10-01")).toMatchObject({ firstDraftOn: "2026-11-25" });
    expect(designDates("2027-06-01", "2027-04-01")).toMatchObject({ firstDraftOn: "2027-05-27" });
    expect(designDates("2027-09-07", "2027-07-06")).toMatchObject({ firstDraftOn: "2027-09-02" });
  });

  it("are more for a bigger job", () => {
    const send = (kind: DesignKind) => designDates("2027-04-30", "2027-01-04", [kind]).sendBy;
    expect([send("event"), send("shirts"), send("series"), send("booklet"), send("big")]).toEqual(["2027-04-23", "2027-04-23", "2027-04-16", "2027-04-02", "2027-03-26"]);
  });

  it("are the earliest honest ones when it is too late, and when no day is set", () => {
    expect(designDates("2026-12-28", "2026-12-24")).toMatchObject({ tooLate: true, sendBy: "2026-12-24", firstDraftOn: "2026-12-30", finalOn: "2027-01-04" });
    expect(designDates(null, "2026-12-25")).toMatchObject({ tooLate: false, usualSendBy: null, sendBy: "2026-12-28" });
  });
});

describe("the brief", () => {
  const dates = designDates("2027-02-05", "2027-01-04");
  it("is in the asker's own words, and guesses no printed size", () => {
    const a = answers({ text: { made: "A slide and a card", seen: "Neighbors. Come hungry.", words: "Soup Supper. 5:00 PM.", dims: "5 by 7", links: "https://example.org/x" }, lists: { used: ["Slides", "Something printed"], look: ["Warm", "Simple"] } });
    expect(fillBrief(from(a), dates)).toEqual({
      title: "Soup Supper", finalized: null, content: "Soup Supper. 5:00 PM.", firstDraftOn: "2027-02-03", finalOn: "2027-02-05", sizes: ["1920x1080"], bleeds: true, audience: "Everyone",
      inspiration: "https://example.org/x", fileTypes: [".jpg", ".pdf"], stockPhotos: null,
      description: "A slide and a card\nWho will see it, and what it should do: Neighbors. Come hungry.\nThe look: Warm, Simple\nSize: 5 by 7",
    });
    expect(fillBrief(from(), dates)).toMatchObject({ content: "Soup Supper\nSunday, February 21, 5:00 PM\nFellowship hall", sizes: [], bleeds: false, fileTypes: [".jpg"] });
  });

  it("keeps the dates a person typed and moves the others with the day", () => {
    const job = { dueOn: "2027-02-05", doneOn: null };
    const values = { ...fillBrief(from(), dates), finalOn: "2027-02-10" };
    expect(touchedBy(fillBrief(from(), dates), values, [])).toEqual(["finalOn"]);
    const stored: DesignStored = { sentOn: null, firstDraftOn: null, finalOn: null, brief: { values, touched: ["finalOn"] }, draftLink: "", facts: null, factsNote: "" };
    expect(designNow(stored, job, from(), "2027-02-02")).toMatchObject({ firstDraftOn: "2027-02-05", finalOn: "2027-02-10", tooLate: true, late: true });
    expect(designNow(null, job, from(), "2027-01-04")).toMatchObject({ state: "to_send", sendBy: "2027-01-29", stepDay: "2027-01-29", late: false });
    expect(designNow(null, { ...job, doneOn: "2027-01-04" }, from(), "2027-03-01")).toMatchObject({ state: "done", late: false, stepDay: null });
    // Sent: nothing is asked of anyone here until the final is due.
    const sent = { ...stored, sentOn: "2027-01-29", firstDraftOn: "2027-02-03", finalOn: "2027-02-05" };
    expect(designNow(sent, job, from(), "2027-02-05")).toMatchObject({ state: "with_design", stepDay: "2027-02-05", late: false });
    expect(designNow(sent, job, from(), "2027-02-06")).toMatchObject({ late: true });
    expect(designNow(null, { dueOn: null, doneOn: null }, from(), "2027-01-04")).toMatchObject({ stepDay: null, late: false });
  });

  it("holds up only the places it is for", () => {
    const at = (icon: "monitor" | "share" | "mic") => ({ placeId: icon, icon });
    const waits = (a: Answers, brief?: { placeIds: string[] }) => (["monitor", "share", "mic"] as const).filter((i) => waitsForDesign(at(i), brief, a));
    expect(waits(answers({ lists: { used: ["Social"] } }))).toEqual(["share"]);
    expect(waits(answers({ lists: { used: ["A logo"] } }))).toEqual([]);
    expect(waits(answers())).toEqual(["monitor", "share"]);
    expect(waits(answers(), { placeIds: ["mic"] })).toEqual(["mic"]);
  });
});
