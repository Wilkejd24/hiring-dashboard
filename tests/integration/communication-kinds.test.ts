// Story 22.16: what each kind asks on the server, what opens what, the jobs, and requests from before. Pure; made up.
import { cleanRequest } from "@/data/communications/request-input";
import { describe, expect, it } from "vitest";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, cleanAnswers, jobsFor, neededOn, readAnswers, readyBy, told, type Answers, type Need } from "@/data/communications/request";
import { DEFAULT_DEADLINES } from "@/data/communications/deadlines";
import { longDay } from "@/data/communications/days";
import { meetTimes, whenWords, wouldLike } from "@/data/communications/request-words";
import { answersOf, clean, input, TODAY } from "./communication-kinds-form";

const problems = (given: RequestInput) => Object.keys(clean(given).problems).sort();
const empty = (needs: Need[]): RequestInput => ({ what: "", audience: "", when: "date", date: "", note: "", askedBy: "", answers: { ...blankAnswers(), form: 2, needs } });

/** Every required answer of each kind, by the name the server gives it. */
const REQUIRED: Record<Need, string[]> = {
  design: ["about", "audience", "designBy", "final", "pieces", "what"],
  tell: ["action", "audience", "date", "what", "where", "why"],
  signup: ["audience", "date", "what"],
  video: ["audience", "video", "videoBy", "videoKind", "what"],
  print: ["attachments-print", "printBy", "printCopies", "printSize", "printWhat", "what"],
  web: ["webBy", "webFix", "webPage", "what"],
  event: ["audience", "date", "eventAbout", "eventMeet", "what"],
  other: ["other", "what"],
};

describe("what is required", () => {
  for (const [need, keys] of Object.entries(REQUIRED) as [Need, string[]][]) {
    it(`${need}: all of it, and one at a time`, () => {
      expect(problems(empty([need]))).toEqual(keys);
      expect(problems(input([need]))).toEqual([]);
      for (const key of keys) {
        const given = input([need]);
        if (key === "what" || key === "audience" || key === "date") given[key] = "";
        else if (key === "attachments-print") delete given.answers.text.printHas;
        else if (key in given.answers.lists) delete given.answers.lists[key as "pieces"];
        else delete given.answers.text[key as "about"];
        expect(problems(given), key).toEqual([key]);
      }
    });
  }

  it("asks who it is for and when only where the kind does", () => {
    expect(clean(input(["web"], { audience: "Families", date: "2027-03-14" })).values).toMatchObject({ audience: "", onDate: null });
    expect(problems(input(["tell"], { when: "unsure", date: "" }))).toEqual([]);
    // A big event always has a date, whatever the form said about when.
    expect(problems(input(["event"], { when: "none", date: "" }))).toEqual(["date"]);
    // From a calendar event the date stays for any kind, and may be taken out.
    expect(clean({ ...input(["web"]), date: "2027-03-14" }).values.onDate).toBeNull();
  });

  it("takes a count as a whole number", () => {
    for (const count of ["0", "lots", "1.5", "-2"]) expect(problems(input(["print"], {}, { printCopies: count })), count).toEqual(["printCopies"]);
    expect(problems(input(["print"], {}, { printCopies: "1,200" }))).toEqual([]);
  });

  it("takes no day that has gone by, unless the request already had it", () => {
    const given = input(["print"], {}, { printBy: "2026-12-23" });
    expect(problems(given)).toEqual(["printBy"]);
    expect(cleanRequest(given, TODAY, null, false, { printBy: "2026-12-23" }).problems).toEqual({});
  });

  it("takes a file in its spot instead of the tick", () => {
    const given = input(["print"], {}, { printHas: "" });
    expect(problems({ ...given, attachments: { items: [{ spot: "print", link: "example.org", note: "" }], removed: [] } })).toEqual([]);
    expect(problems({ ...given, attachments: { items: [{ spot: "extra", link: "example.org", note: "" }], removed: [] } })).toEqual(["attachments-print"]);
  });
});

describe("what opens what", () => {
  const design = (text: Answers["text"], lists: Answers["lists"] = { pieces: ["flyer"] }) => problems(input(["design"], {}, text, lists));
  const kept = (need: Need, text: Answers["text"], lists: Answers["lists"] = {}) => clean(input([need], {}, text, lists)).values.answers.text;

  it("a template, a change and a size", () => {
    expect(design({ make: "template" })).toEqual(["app", "size2", "varies"]);
    expect(design({ make: "change" })).toEqual(["fix"]);
    expect(design({ size2: "other" })).toEqual(["sizeOther"]);
    expect(design({ size2: "letter" })).toEqual([]);
    expect(design({ size2: "letter" }, { pieces: ["flyer", "else"] })).toEqual(["pieceOther"]);
  });

  it("printing a design, and talking it over", () => {
    expect(design({ size2: "letter", print: "yes" })).toEqual(["copies", "paper"]);
    expect(design({ size2: "letter", print: "yes" }, { pieces: ["sign"] })).toEqual(["copies"]);
    expect(design({ make: "change", fix: "The date", print: "yes" })).toEqual(["copies", "paper", "size2"]);
    expect(design({ size2: "letter", talk: "yes" })).toEqual(["meet"]);
    expect(problems(input(["video"], {}, { videoTalk: "yes" }))).toEqual(["videoMeet"]);
    expect(problems(input(["print"], {}, { printWhat: "else" }))).toEqual(["printWhatOther"]);
  });

  it("drops the answers to questions that are closed", () => {
    const changed = kept("design", { make: "change", fix: "The date", about: "Old", words: "Old", photos: "yes", shape: "wide", copies: "9", meet: "Noon" }, { pieces: ["flyer"] });
    for (const key of ["about", "words", "final", "photos", "shape", "copies", "meet"]) expect(changed, key).not.toHaveProperty(key);
    expect(kept("print", { printSizeOther: "5 by 7", printStaple: "yes", printSides: "both" })).not.toHaveProperty("printSizeOther");
    expect(kept("print", { printSides: "both", printPaper: "thick" })).toEqual({ printHas: "yes", printWhat: "poster", printSize: "large", printCopies: "12", printBy: "2027-02-05" });
    expect(kept("video", { videoMeet: "Noon", about: "of a design" })).not.toHaveProperty("videoMeet");
  });

  it("keeps a design's size and count apart from printing's", () => {
    const { values, problems: wrong } = clean(input(["design", "print"], {}, { size2: "postcard", print: "yes", copies: "40", paper: "thick", printSize: "large", printCopies: "12" }, { pieces: ["flyer"] }));
    expect(wrong).toEqual({});
    expect(values.answers.text).toMatchObject({ size2: "postcard", copies: "40", paper: "thick", printSize: "large", printCopies: "12" });
    expect(told("design", values.answers, longDay)).toContainEqual({ label: "How many?", words: "40" });
    expect(told("print", values.answers, longDay)).toContainEqual({ label: "How many?", words: "12" });
  });
});

describe("the jobs", () => {
  it("are one for each kind but promotion, and printing for a design to print", () => {
    const all: Need[] = ["design", "tell", "signup", "video", "print", "web", "event", "other"];
    expect(all.map((need) => jobsFor(answersOf([need])))).toEqual([["design"], [], ["signup"], ["video"], ["print"], ["web"], ["event"], ["other"]]);
    expect(jobsFor(answersOf(["design"], { print: "yes" }))).toEqual(["design", "print"]);
    expect(jobsFor(answersOf(["design", "print"], { print: "yes" }))).toEqual(["design", "print"]);
    expect(jobsFor(answersOf(["web", "design", "tell", "video"], { print: "yes" }))).toEqual(["web", "design", "print", "video"]);
  });

  it("start on the day asked for, also when the event has a date", () => {
    const answers = answersOf(["design", "print", "web"], { print: "yes" });
    const day = (kind: "design" | "print" | "web") => readyBy(kind, answers, "2027-03-14", TODAY, DEFAULT_DEADLINES);
    expect([day("design"), day("print"), day("web")]).toEqual(["2027-02-01", "2027-02-01", "2027-01-20"]);
    expect(neededOn("design", answers, "2027-03-14", TODAY, DEFAULT_DEADLINES)).toBe("2027-02-01");
    expect(readyBy("event", answersOf(["event"]), "2027-03-14", TODAY, DEFAULT_DEADLINES)).toBeNull();
  });

  it("says where promotion is wanted and when they could meet", () => {
    expect(wouldLike(answersOf(["tell"]))).toBe("Friday email, Slides");
    expect(meetTimes(answersOf(["design", "video"], { talk: "yes", meet: "Tuesdays", videoTalk: "no", videoMeet: "Never" }))).toBe("Tuesdays");
    expect(meetTimes(answersOf(["event"]))).toBe("Tuesdays");
    expect(whenWords(null, { ...answersOf(["web"]), when: "unsure" })).toBe("");
    expect(whenWords(null, { ...answersOf(["tell"]), when: "unsure" })).toBe("Date not sure yet");
  });
});

describe("requests from before", () => {
  const before: [string, Answers][] = [
    ["22.5", { ...blankAnswers(), needs: ["tell", "design"], text: { why: "Free", action: "Come", made: "A slide", seen: "Neighbors", size: "event", designBy: "2027-02-01" }, lists: { used: ["Slides"] } }],
    ["22.14", { ...blankAnswers(), needs: ["design", "video"], text: { make: "new", about: "Welcome", dims: "5 by 7", designBy: "2027-02-01", videoKind: "short", video: "A promo", videoBy: "2027-02-03" }, lists: { pieces: ["flyer"] } }],
  ];
  for (const [story, stored] of before) {
    it(`${story}: is read and saved without a new question`, () => {
      const read = readAnswers(stored, null);
      const { answers, problems: wrong } = cleanAnswers(read, "unsure");
      expect(wrong).toEqual({});
      expect(answers).not.toHaveProperty("form");
      expect(answers.needs).toEqual(stored.needs);
      expect(answers.text).toMatchObject(stored.text);
      expect(jobsFor(read)).toEqual(stored.needs.filter((n) => n !== "tell"));
    });
  }

  it("an old form left open is held to the old rules", () => {
    const old = { ...input(["tell"]), audience: "", answers: { ...blankAnswers(), needs: ["tell" as const, "print" as const], text: { why: "Free", action: "Come" } } };
    expect(clean(old).values.answers.needs).toEqual(["tell"]);
    expect(problems(old)).toEqual(["audience"]);
  });

  it("this form: is read and saved as it was", () => {
    const sent = clean(input(["web", "design"])).values.answers;
    const read = readAnswers(sent, "2027-03-14");
    expect(clean({ ...input(["web", "design"]), answers: read }).values.answers).toEqual(sent);
    expect(sent).toMatchObject({ form: 2, first: "web", needs: ["web", "design"] });
  });
});
