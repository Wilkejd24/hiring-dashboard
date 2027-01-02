// Story 22.15: each check of the AI's answer: repaired by the second try, left out, or the draft failed.

import { describe, expect, it, vi } from "vitest";
import { writeParts } from "@/data/access/communications-brief-draft";
import { briefInput } from "@/data/communications/brief-draft";
import { checkAnswer, usableParts } from "@/data/communications/brief-draft-check";
import { blankAnswers } from "@/data/communications/request";

const input = briefInput(
  { what: "Soup Supper", audience: "Families", onDate: null, answers: { ...blankAnswers(), needs: ["design"], text: { about: "Neighbors should come hungry on a Sunday in March, to our two tables. We say \"come as you are\". Red chairs." }, lists: { pieces: ["slides"] } } },
  [{ question: "What goes on the back?", answer: "More events." }],
);

const good = { job: "A slide for our supper.", goal: "Help neighbors come hungry.", reader: "They see it on Sunday.", pieces: [{ piece: "Slides", note: "Keep it warm." }], look: "Warm matters.", avoid: "Clutter.", questions: ["Which logo should they use?"] };

/** One thing each check refuses. */
const BAD: [string, string][] = [
  ["a part too long", "word ".repeat(90)],
  ["a link", "See example.org today."],
  ["an address", "Write sam@example for more."],
  ["a hashtag", "Join us #supper."],
  ["markup", "- Come hungry."],
  ["a number in digits", "Feed 200 people."],
  ["a number word", "Show three bowls."],
  ["hundreds", "Hundreds are coming."],
  ["a month", "It is in April."],
  ["a weekday", "Come on friday."],
  ["a made-up name", "Meet Pastor Smith there."],
  ["a made-up quotation", 'The words "dinner is free" matter.'],
  ["a color", "Make it blue."],
];

const service = (...answers: unknown[]) => {
  const draftBrief = vi.fn(async (_input: unknown, _ms: number, _problem?: string) => JSON.stringify(answers[Math.min(draftBrief.mock.calls.length, answers.length) - 1]));
  return { draftBrief };
};

describe("the checks", () => {
  it("pass an answer that keeps to what was sent", () => {
    expect(checkAnswer(good, input).reasons).toEqual([]);
    expect(checkAnswer({ ...good, job: "We have two tables, red chairs and \"come as you are\". Come in March." }, input).reasons).toEqual([]);
  });

  it.each(BAD)("refuse %s: repaired by the second try, left out, or failed", async (name, words) => {
    // A question may count in words.
    const counts = name === "a number word" || name === "hundreds";
    const repaired = service({ ...good, look: words }, good);
    expect((await writeParts(repaired, input)).look).toBe(good.look);
    expect(repaired.draftBrief).toHaveBeenCalledTimes(2);
    expect(repaired.draftBrief.mock.calls[1][2]).toBeTruthy();

    const left = await writeParts(service({ ...good, goal: words, look: words, reader: words, avoid: words, pieces: [{ piece: "Slides", note: words }], questions: [`${words}?`] }), input);
    expect(left).toMatchObject({ job: good.job, goal: "", look: "", reader: "", avoid: "", notes: { Slides: "" }, questions: counts ? [`${words}?`] : [] });

    await expect(writeParts(service({ ...good, job: words }), input)).rejects.toMatchObject({ code: "bad_draft" });
  });

  it("let the goal be empty, without asking again", async () => {
    const once = service({ ...good, goal: "" });
    expect((await writeParts(once, input)).goal).toBe("");
    expect(once.draftBrief).toHaveBeenCalledTimes(1);
  });

  it("let a question count in words, but not in digits", () => {
    expect(checkAnswer({ ...good, questions: ["Does it need one side or two?"] }, input).reasons).toEqual([]);
    expect(checkAnswer({ ...good, questions: ["Will 200 people come?"] }, input)).toMatchObject({ questions: [] });
  });

  it("repair what is safe without asking again", async () => {
    const once = service({ ...good, job: "A slide — for our supper! 🎉", goal: "**Help** neighbors come." });
    expect(await writeParts(once, input)).toMatchObject({ job: "A slide, for our supper.", goal: "Help neighbors come." });
    expect(once.draftBrief).toHaveBeenCalledTimes(1);
  });

  it("refuse an answer of the wrong shape, extra fields and unlisted pieces", async () => {
    await expect(writeParts(service("nonsense"), input)).rejects.toMatchObject({ code: "bad_draft" });
    expect(checkAnswer({ ...good, title: "New title" }, input).reasons).not.toEqual([]);
    const listed = await writeParts(service({ ...good, pieces: [{ piece: "Banner", note: "Big." }, { piece: "Slides", note: "Warm." }] }), input);
    expect(listed.notes).toEqual({ Slides: "Warm." });
  });

  it("keep three questions that end in a question mark, and drop one already answered", async () => {
    const parts = await writeParts(service({ ...good, questions: ["what goes on the BACK", "Which logo?", "Which colors", "How much has to fit?"] }), input);
    expect(parts.questions).toEqual(["Which logo?"]);
    expect(checkAnswer({ ...good, questions: [`${"long ".repeat(30)}?`] }, input).questions).toEqual([]);
  });

  it("keep the whole under 200 words by leaving out the lesser parts", () => {
    const long = "come hungry ".repeat(30);
    const checked = checkAnswer({ ...good, job: long, goal: long, reader: long, look: long, avoid: long }, input);
    expect(checked.reasons.join(" ")).toContain("under 150 words");
    expect(usableParts(checked)).toMatchObject({ reader: long.trim(), look: "", avoid: "" });
  });

  it("do not ask again with less than eight seconds left, and keep the first when the second call fails", async () => {
    const once = service({ ...good, look: "Make it blue." });
    expect((await writeParts(once, input, 7_000)).look).toBe("");
    expect(once.draftBrief).toHaveBeenCalledTimes(1);
    let calls = 0;
    const fails = { draftBrief: async () => (++calls === 1 ? JSON.stringify({ ...good, look: "Make it blue." }) : Promise.reject(new Error("down"))) };
    expect(await writeParts(fails, input)).toMatchObject({ job: good.job, look: "" });
  });
});
