import { ADDABLE, NEED_LABELS } from "./kinds";
import type { Question } from "./question";

/** Story 22.16: the questions of the two new kinds that are not printing, "Website change" and "Big event". */

export const WEBSITE_QUESTIONS: Question[] = [
  { kind: "line", key: "webPage", label: "Which page?", aside: "Its name or a link", needed: "Say which page." },
  { kind: "lines", key: "webFix", label: "What should change?", example: "Check-in opens at 8:45, not 9:00.", needed: "Say what should change." },
  { kind: "file", key: "webFiles", spot: "extra", label: "Files or pictures", aside: "If you have any" },
  { kind: "day", key: "webBy", label: "When do you need it?", needed: "Choose a day." },
];

export const EVENT_QUESTIONS: Question[] = [
  { kind: "lines", key: "eventAbout", label: "Tell us about it", needed: "Tell us a little about it." },
  {
    kind: "many", key: "eventNeeds", label: "What do you think you’ll need?", aside: "A first guess is fine",
    options: [...ADDABLE.map((need) => ({ id: need, label: NEED_LABELS[need] })), { id: "unsure", label: "Not sure", alone: true }],
  },
  { kind: "line", key: "eventMeet", label: "When could you meet?", example: "Tuesdays before noon", needed: "Give us a day or time that works." },
];
