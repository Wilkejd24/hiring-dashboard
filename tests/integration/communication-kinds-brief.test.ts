// Story 22.16: the design brief from the new form's answers, field by field. An older request's brief does not change. Made up.
import { describe, expect, it } from "vitest";
import { designDates, fillBrief } from "@/data/communications/design";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { answersOf } from "./communication-kinds-form";

const dates = designDates("2027-02-05", "2027-01-04");
const brief = (text: Answers["text"], lists: Answers["lists"]) => fillBrief({ what: "Soup Supper", audience: "Families", onDate: null, answers: answersOf(["design"], text, lists) }, dates);

const BASE = { title: "Soup Supper", firstDraftOn: dates.firstDraftOn, finalOn: dates.finalOn, audience: "Families", inspiration: "No examples given" };

describe("the brief", () => {
  it("a calendar we fill in ourselves", () => {
    expect(brief({ make: "template", app: "canva", fills: "Office", size2: "letter", shape: "choose", sides: "both", varies: "The month", about: "For the fridge" }, { pieces: ["calendar"], look: ["Warm"] })).toEqual({
      ...BASE, finalized: false, content: "What changes, and what stays: The month", sizes: ["Letter portrait"], bleeds: true, fileTypes: [".pdf"], stockPhotos: false,
      description: "Make: Calendar or schedule\nThis is a template we fill in ourselves. We need one we can edit in Canva, not only a finished file.\nWho fills it in: Office\nFor the fridge\nThe look: Warm\nSize: Letter page. Either way up is fine. Both sides.",
    });
  });

  it("a new flyer with its words and photos", () => {
    expect(brief({ size2: "large", shape: "wide", sides: "one", words: "Soup at 5", final: "notyet", photos: "yes", designWhy: "We print that week" }, { pieces: ["flyer"] })).toEqual({
      ...BASE, finalized: false, content: "Soup at 5", sizes: ["Tabloid landscape"], bleeds: true, fileTypes: [".pdf"], stockPhotos: true,
      description: "Make: Flyer, poster or card\nFeel welcome\nSize: Large page, 11 by 17, wide. One side.\nWhy that day: We print that week",
    });
  });

  it("a change to one we have", () => {
    expect(brief({ make: "change", about: "", fix: "The date", photos: "yes" }, { pieces: ["flyer"] })).toEqual({
      ...BASE, finalized: true, content: "What should change: The date", sizes: [], bleeds: true, fileTypes: [".pdf"], stockPhotos: false,
      description: "Make: Flyer, poster or card\nThis is a change to one we have.",
    });
  });

  it("a logo, and slides alone", () => {
    expect(brief({}, { pieces: ["logo"] })).toMatchObject({ finalized: true, sizes: [], fileTypes: [".jpg", ".png"], stockPhotos: false, bleeds: false });
    expect(brief({ photos: "no" }, { pieces: ["slides"] })).toEqual({
      ...BASE, finalized: true, content: "Soup Supper", sizes: ["1920x1080"], bleeds: false, fileTypes: [".jpg"], stockPhotos: false,
      description: "Make: Slides\nFeel welcome",
    });
  });

  it("a size not known, and another size", () => {
    expect(brief({ size2: "unsure", sides: "one" }, { pieces: ["flyer"] })).toMatchObject({ sizes: [], description: "Make: Flyer, poster or card\nFeel welcome\nSize: not sure yet, pick it before sending. One side." });
    expect(brief({ size2: "other", sizeOther: "5 by 7 inches" }, { pieces: ["sign"] })).toMatchObject({ sizes: ["In the content area"], content: expect.stringMatching(/\nSize: 5 by 7 inches$/), description: "Make: Sign or banner\nFeel welcome\nSize: 5 by 7 inches." });
    expect(brief({ size2: "postcard", shape: "wide" }, { pieces: ["flyer"] })).toMatchObject({ sizes: ["6x4 postcard"] });
  });

  it("of an older request is as it was", () => {
    const answers: Answers = { ...blankAnswers(), needs: ["design"], text: { make: "new", about: "Welcome", dims: "5 by 7" }, lists: { pieces: ["logo"] } };
    expect(fillBrief({ what: "Soup Supper", audience: "Families", onDate: null, answers }, dates)).toMatchObject({ finalized: null, inspiration: "", fileTypes: [".jpg"], stockPhotos: null, description: "Make: Logo\nWelcome\nSize: 5 by 7" });
  });
});
