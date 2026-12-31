// Story 22.16: the form as the browser sends it, filled in, for the tests of each kind. Everything is made up.
import { cleanRequest } from "@/data/communications/request-input";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, type Answers, type Need } from "@/data/communications/request";

export const TODAY = "2026-12-24";

/** A whole answer to each kind. */
export const FILLED: Record<Need, { text: Answers["text"]; lists?: Answers["lists"] }> = {
  design: { text: { make: "new", about: "Feel welcome", final: "yes", designBy: "2027-02-01" }, lists: { pieces: ["slides"] } },
  tell: { text: { why: "A warm meal", action: "Sign up" }, lists: { where: ["email", "slides"] } },
  signup: { text: {} },
  video: { text: { videoKind: "short", video: "Try serving", videoBy: "2027-02-03" } },
  print: { text: { printHas: "yes", printWhat: "poster", printSize: "large", printCopies: "12", printBy: "2027-02-05" } },
  web: { text: { webPage: "Kids", webFix: "The time", webBy: "2027-01-20" } },
  event: { text: { eventAbout: "Easter morning", eventMeet: "Tuesdays" } },
  other: { text: { other: "A note to volunteers" } },
};

export function answersOf(needs: Need[], text: Answers["text"] = {}, lists: Answers["lists"] = {}): Answers {
  return {
    ...blankAnswers(),
    form: 2,
    needs,
    first: needs[0],
    text: Object.assign({}, ...needs.map((n) => FILLED[n].text), text),
    lists: Object.assign({}, ...needs.map((n) => FILLED[n].lists ?? {}), lists),
  };
}

export const input = (needs: Need[], over: Partial<RequestInput> = {}, text: Answers["text"] = {}, lists: Answers["lists"] = {}): RequestInput => ({
  what: "Soup Supper",
  audience: "Families",
  when: "date",
  date: "2027-03-14",
  note: "",
  askedBy: "",
  answers: answersOf(needs, text, lists),
  ...over,
});

export const clean = (given: RequestInput) => cleanRequest(given, TODAY, null, false);
