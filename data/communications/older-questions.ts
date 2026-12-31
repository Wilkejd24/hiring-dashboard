import type { Question } from "./question";

/** The questions of the form before story 22.16, for requests sent with it. Design's are in design-questions.ts. */

export const OLDER_QUESTIONS: Record<"tell" | "signup" | "video" | "other", Question[]> = {
  tell: [
    { kind: "lines", key: "why", label: "Why would someone want to come?", hint: "Say what they get out of it.", example: "A warm meal and an easy way to meet the people you sit near on Sunday.", needed: "Give one good reason." },
    { kind: "line", key: "action", label: "What is the one thing they should do?", example: "Sign up to bring a soup", needed: "Name one thing. If there are two, pick the first step." },
    { kind: "line", key: "cost", label: "What does it cost?", example: "Free" },
    { kind: "line", key: "contact", label: "Who can answer questions?", example: "Sam, at the front desk" },
    { kind: "day", key: "tellFrom", label: "When should we start telling people?", aside: "If you know" },
  ],
  signup: [
    { kind: "day", key: "closes", label: "When does it close?" },
    { kind: "line", key: "spots", label: "How many can come?", example: "120, or no limit" },
    { kind: "line", key: "askThem", label: "What should we ask them?", hint: "Only what you will use.", example: "Name, and which soup they are bringing" },
  ],
  video: [
    { kind: "one", key: "videoKind", label: "What kind of video?", needed: "Pick one.", options: [{ id: "short", label: "A short opener" }, { id: "long", label: "Something longer" }] },
    { kind: "lines", key: "video", label: "What should people know, feel or do after watching it?", example: "See that serving with kids is fun, and sign up to try it once.", needed: "Say what the video is for." },
    { kind: "day", key: "videoBy", label: "When do you need it?", needed: "Choose a day.", noDate: true },
  ],
  other: [
    { kind: "lines", key: "other", label: "What do you need?", example: "Help writing a note to our volunteers.", needed: "Say what you need." },
    { kind: "day", key: "otherBy", label: "When do you need it?", aside: "If there is a day", noDate: true },
  ],
};

