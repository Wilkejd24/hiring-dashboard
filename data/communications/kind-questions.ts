import { NO_YES, type Question } from "./question";

/** Story 22.16: the questions of Promotion, Sign-up, Video and Something else. */

export const PROMOTION_QUESTIONS: Question[] = [
  { kind: "lines", key: "why", label: "Why would someone want to come?", hint: "Say what they get out of it.", example: "A warm meal and an easy way to meet people.", needed: "Give one good reason." },
  { kind: "line", key: "action", label: "What is the one thing they should do?", example: "Sign up to bring a soup", needed: "Name one thing." },
  { kind: "line", key: "cost", label: "What does it cost?", example: "Free" },
  { kind: "line", key: "contact", label: "Who can answer questions?", example: "The front desk" },
  {
    kind: "many", key: "where", label: "Where would you like it?", aside: "Pick all that fit", hint: "We’ll make the final plan and show you where it goes.", needed: "Pick at least one. “You choose” is fine.",
    options: [{ id: "email", label: "Friday email" }, { id: "slides", label: "Slides" }, { id: "stage", label: "Stage" }, { id: "social", label: "Social" }, { id: "choose", label: "You choose", alone: true }],
  },
  { kind: "day", key: "tellFrom", label: "When should we start telling people?", aside: "If you know" },
  { kind: "day", key: "until", label: "When should we stop?", aside: "If you know", asked: (g) => g.when === "none" },
];

export const SIGNUP_QUESTIONS: Question[] = [
  { kind: "day", key: "closes", label: "When does it close?", aside: "If you know" },
  { kind: "line", key: "spots", label: "How many can come?", example: "120, or no limit" },
  { kind: "line", key: "askThem", label: "What should we ask them?", example: "Name, and which soup they are bringing" },
];

export const VIDEO_QUESTIONS: Question[] = [
  { kind: "one", key: "videoKind", label: "What kind of video?", needed: "Pick one.", options: [{ id: "short", label: "A short opener" }, { id: "long", label: "Something longer" }] },
  { kind: "lines", key: "video", label: "What should people know, feel or do after watching it?", example: "See that serving with kids is fun, and try it once.", needed: "Say what the video is for." },
  { kind: "day", key: "videoBy", label: "When do you need it?", needed: "Choose a day." },
  { kind: "one", key: "videoTalk", label: "Would you like to talk it over first?", fallback: "no", options: NO_YES },
  { kind: "line", key: "videoMeet", label: "When could you meet?", example: "Tuesdays before noon", needed: "Give us a day or time that works.", asked: (g) => g.text.videoTalk === "yes" },
];

export const OTHER_QUESTIONS: Question[] = [
  { kind: "lines", key: "other", label: "What do you need?", example: "Help writing a note to our volunteers.", needed: "Say what you need." },
  { kind: "day", key: "otherBy", label: "When do you need it?", aside: "If there is a day" },
];
