// Story 22.14: what "Design something" asks, how long it takes, what the brief says and which places wait. Pure; made up.
import { describe, expect, it } from "vitest";
import { DEFAULT_DEADLINES, type Deadlines } from "@/data/communications/deadlines";
import { designDates, fillBrief, teamDays, waitsForDesign } from "@/data/communications/design";
import { designKinds } from "@/data/communications/design-kinds";
import { PIECES } from "@/data/communications/design-pieces";
import { blankAnswers, cleanAnswers, told, weeksFor, type Answers } from "@/data/communications/request";

const answers = (text: Answers["text"] = {}, lists: Answers["lists"] = {}): Answers => ({ ...blankAnswers(), needs: ["design"], text, lists });
const clean = (a: Answers) => cleanAnswers(a, "date");
const problems = (a: Answers) => clean(a).problems;

describe("the questions", () => {
  const all: Answers["text"] = { pieceOther: "A sticker", app: "canva", fills: "Office", dims: "Letter", varies: "The month", fix: "The date", about: "Welcome", words: "Hello" };
  const picked = { pieces: ["flyer", "else"], look: ["Warm"] };

  it("asks each of new, change and template its own and no others, and keeps only those", () => {
    const kept = (make: string) => Object.keys(clean(answers({ ...all, make }, picked)).answers.text).sort();
    expect(kept("new")).toEqual(["about", "dims", "make", "pieceOther", "words"]);
    expect(kept("change")).toEqual(["fix", "make", "pieceOther"]);
    expect(kept("template")).toEqual(["about", "app", "dims", "fills", "make", "pieceOther", "varies"]);
    expect(clean(answers({ ...all, make: "change" }, picked)).answers.lists).toEqual({ pieces: ["flyer", "else"] });
  });

  it("refuses each required one left empty, in its own words", () => {
    expect(problems(answers())).toEqual({ pieces: "Pick at least one.", about: "Tell us a little about it." });
    expect(problems(answers({ make: "change" }, { pieces: ["else"] }))).toEqual({ pieceOther: "Say what it is.", fix: "Say what should change." });
    expect(problems(answers({ make: "template" }, { pieces: ["logo"] }))).toEqual({ app: "Pick one. “Not sure” is fine.", varies: "Say what changes and what stays.", about: "Tell us a little about it." });
    expect(cleanAnswers(answers({ about: "x" }, { pieces: ["logo"] }), "none").problems).toEqual({ designBy: "Choose a day." });
  });

  it("drops what was not asked, keeps new when nothing is sent, and lets “You choose” stand alone", () => {
    // A logo is not on paper, so no size.
    const { answers: kept } = clean(answers({ about: "x", dims: "Big" }, { pieces: ["logo"], look: ["Warm", "You choose", "Bold"] }));
    expect(kept).toMatchObject({ text: { make: "new", about: "x" }, lists: { pieces: ["logo"], look: ["You choose"] } });
    expect(kept.text).not.toHaveProperty("dims");
    expect(problems(answers({ about: "x" }, { pieces: ["nonsense"] }))).toEqual({ pieces: "Pick at least one." });
  });

  it("reads the answers back with their labels", () => {
    expect(told("design", answers({ make: "template", app: "office", varies: "Dates" }, { pieces: ["calendar", "social"] }), String).map((l) => l.words)).toEqual(["Calendar or schedule, Social media picture", "A template we fill in ourselves", "Word or PowerPoint", "Dates"]);
  });
});

describe("how long it takes", () => {
  const of = (pieces: string[], text: Answers["text"] = {}) => designKinds(answers(text, { pieces }));
  const weeks = (a: Answers, d: Deadlines = DEFAULT_DEADLINES) => weeksFor("design", a, d);

  it("goes by each piece alone", () => {
    expect(PIECES.map((p) => [p.id, weeks(answers({}, { pieces: [p.id] })), teamDays(of([p.id]))])).toEqual(
      [["slides", 2, 5], ["social", 2, 5], ["signup", 2, 5], ["flyer", 2, 5], ["sign", 2, 5], ["calendar", 2, 5], ["booklet", 5, 20], ["shirts", 2, 5], ["logo", 3, 10], ["series", 3, 10], ["else", 2, 5]].map(([id, w, days]) => {
        const all = days as number, changes = Math.round(all * 0.4);
        return [id, w, { draft: all - changes, changes }];
      }),
    );
  });

  it("takes the longest of them, and five is big", () => {
    expect(weeks(answers({}, { pieces: ["slides", "booklet"] }))).toBe(5);
    const five = ["slides", "social", "flyer", "sign", "shirts"];
    expect(of(five)).toContain("big");
    expect(weeks(answers({}, { pieces: five }))).toBe(6);
    expect(teamDays(of(five))).toEqual({ draft: 15, changes: 10 });
    expect(of(five.slice(1))).not.toContain("big");
    const series = { ...DEFAULT_DEADLINES, weeks: { ...DEFAULT_DEADLINES.weeks, series: 9 } };
    expect(weeks(answers({}, { pieces: ["logo", "booklet"] }), series)).toBe(9);
  });

  it("is a small job for a change, whatever is picked", () => {
    expect(of(["booklet"], { make: "change" })).toEqual(["event"]);
    expect(of(["slides", "social", "flyer", "sign", "booklet"], { make: "change" })).toEqual(["event"]);
    expect(of(["booklet"], { make: "template" })).toEqual(["booklet"]);
    expect(of([])).toEqual(["event"]);
  });
});

describe("the brief", () => {
  const dates = designDates("2027-02-05", "2027-01-04");
  const brief = (a: Answers, onDate: string | null = null, what = "Monthly calendar") => fillBrief({ what, audience: "Everyone on Sunday", onDate, answers: a }, dates);

  it("says the whole of the calendar template", () => {
    const a = answers(
      { make: "template", app: "canva", fills: "Office", dims: "Letter, both sides", varies: "The month, the dates and the events change. Our name and address stay.", about: "It goes on the fridge. Easy to read.", designWhy: "We print that week" },
      { pieces: ["calendar"], look: ["Warm", "Simple"] },
    );
    expect(brief(a)).toEqual({
      title: "Monthly calendar", finalized: null, content: "What changes, and what stays: The month, the dates and the events change. Our name and address stay.",
      firstDraftOn: "2027-02-03", finalOn: "2027-02-05", sizes: [], bleeds: true, audience: "Everyone on Sunday", inspiration: "", fileTypes: [".pdf"], stockPhotos: null,
      description: "Make: Calendar or schedule\nThis is a template we fill in ourselves. We need one we can edit in Canva, not only a finished file.\nWho fills it in: Office\nIt goes on the fridge. Easy to read.\nThe look: Warm, Simple\nSize: Letter, both sides\nWhy that day: We print that week",
    });
    expect(brief({ ...a, text: { ...a.text, app: "unsure" } }).description).toContain("This is a template we fill in ourselves. We need one we can edit. We are not sure yet in which program.\n");
  });

  it("says a change is one", () => {
    const a = answers({ make: "change", fix: "The date is June 14." }, { pieces: ["flyer"] });
    expect(brief(a)).toMatchObject({ content: "What should change: The date is June 14.", description: "Make: Flyer, poster or card\nThis is a change to one we have.", bleeds: true, fileTypes: [".pdf"] });
  });

  it("names the two sizes it knows, uses the person's own words for something else, and can leave the look to them", () => {
    expect(brief(answers({ about: "Come hungry", words: "Soup Supper" }, { pieces: ["slides", "social", "signup"], look: ["You choose"] }))).toMatchObject({
      content: "Soup Supper", sizes: ["1920x1080", "1080x1080 square"], bleeds: false, fileTypes: [".jpg"],
      description: "Make: Slides, Social media picture, Sign-up page picture\nCome hungry\nThe look: you choose",
    });
    expect(brief(answers({ pieceOther: "A sticker for name tags", about: "x" }, { pieces: ["else"] }), null, "Tags")).toMatchObject({ content: "Tags", sizes: [], bleeds: false, fileTypes: [".jpg"], description: "Make: A sticker for name tags\nx" });
  });
});

it("holds up the places of what was picked", () => {
  const waits = (a: Answers) => (["monitor", "share", "mic"] as const).filter((icon) => waitsForDesign({ placeId: icon, icon }, undefined, a));
  const of = (...pieces: string[]) => waits(answers({}, { pieces }));
  expect([of("slides"), of("social"), of("else"), of("logo"), of("flyer"), of("slides", "social")]).toEqual([["monitor"], ["share"], ["monitor", "share"], [], [], ["monitor", "share"]]);
  expect(waits(answers())).toEqual(["monitor", "share"]);
});
