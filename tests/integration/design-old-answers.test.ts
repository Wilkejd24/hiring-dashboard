// Story 22.14: requests answered before the new design questions keep them, with the same brief, dates and places.
import { describe, expect, it } from "vitest";
import { getRequest } from "@/data/access/communications-answers";
import { changeRequest, sendRequest } from "@/data/access/communications-requests";
import { designNow, waitsForDesign } from "@/data/communications/design";
import { blankAnswers, told, weeksFor, type Answers } from "@/data/communications/request";
import { DEFAULT_DEADLINES } from "@/data/communications/deadlines";
import { ask, NOW, own, sam, setUpFile } from "./communication-requests-setup";

setUpFile();

const OLD: Answers = {
  ...blankAnswers(),
  needs: ["design"],
  text: { size: "booklet", made: "A booklet and a slide", seen: "New families. Feel welcome.", words: "Welcome", dims: "5 by 7", links: "https://example.org/x", designBy: "2027-03-01", designWhy: "They start then" },
  lists: { used: ["Slides", "Something printed"], look: ["Warm", "Simple"] },
};
const noEvent = { when: "none" as const, date: "" };
const send = async (answers: Answers) => {
  const result = await sendRequest(sam, ask({ ...noEvent, answers }), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};

describe("answers from before", () => {
  it("are taken from a form left open, and read back with the old labels", async () => {
    const id = await send(OLD);
    const kept = (await own(id)).answers;
    expect(kept.text).toEqual(OLD.text);
    expect(kept.lists).toEqual(OLD.lists);
    expect(told("design", { ...kept, when: "none" }, String).map((l) => [l.label, l.words])).toEqual([
      ["What kind of job is it?", "A booklet"], ["What do you need made?", "A booklet and a slide"], ["Where will it be used?", "Slides, Something printed"],
      ["Who will see it, and what do you want them to feel or do?", "New families. Feel welcome."], ["Which words fit the look?", "Warm, Simple"],
      ["What exact words must be on it?", "Welcome"], ["What size?", "5 by 7"], ["A link to something you like", "https://example.org/x"],
      ["When do you need it?", "2027-03-01"], ["Why that day?", "They start then"],
    ]);
  });

  it("keep their brief, dates and places", () => {
    expect(weeksFor("design", OLD, DEFAULT_DEADLINES)).toBe(5);
    const now = designNow(null, { dueOn: "2027-03-01", doneOn: null }, { what: "Welcome", audience: "Families", onDate: null, answers: OLD }, "2027-01-04");
    expect(now).toMatchObject({ sendBy: "2027-02-01", firstDraftOn: "2027-02-17", finalOn: "2027-03-01" });
    expect(now.values).toMatchObject({
      content: "Welcome", sizes: ["1920x1080"], bleeds: true, fileTypes: [".jpg", ".pdf"], inspiration: "https://example.org/x",
      description: "A booklet and a slide\nWho will see it, and what it should do: New families. Feel welcome.\nThe look: Warm, Simple\nSize: 5 by 7\nWhy that day: They start then",
    });
    const waits = (["monitor", "share"] as const).filter((icon) => waitsForDesign({ placeId: icon, icon }, undefined, OLD));
    expect(waits).toEqual(["monitor"]);
  });

  it("are changed and saved with nothing lost, and never asked for the new ones", async () => {
    const id = await send(OLD);
    const opened = (await getRequest(sam, id, NOW))!;
    expect(await changeRequest(sam, id, opened.stamp, ask({ ...noEvent, answers: { ...opened.answers, text: { ...opened.answers.text, made: "Only the booklet" } } }), NOW)).toMatchObject({ ok: true });
    const after = (await own(id)).answers;
    expect(after.text).toEqual({ ...OLD.text, made: "Only the booklet" });
    expect(after.lists).toEqual(OLD.lists);
    // Emptied, an old question is asked for again rather than swapped for the new ones.
    const emptied = await changeRequest(sam, id, (await own(id)).stamp, ask({ ...noEvent, answers: { ...after, text: { ...after.text, made: "" } } }), NOW);
    expect(Object.keys((emptied as { error: { fields: object } }).error.fields)).toEqual(["made"]);
  });
});
