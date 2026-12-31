import { isDay } from "./days";
import { designQuestions } from "./design-questions";
import type { RequestState, RequestStatus } from "./model";
import { LINE_MAX, LINES_MAX, type Given, type ListKey, type Question, type RequestWhen, type TextKey } from "./question";

/**
 * Stories 22.5 and 22.6: the one form everything starts from. The questions, their examples and what
 * is kept, shared by the server and the browser. Pure; no database here.
 */

export const NEEDS = ["tell", "design", "signup", "video", "other"] as const;
export type Need = (typeof NEEDS)[number];
export const NEED_LABELS: Record<Need, string> = { tell: "Tell people about it", design: "Design something", signup: "Let people sign up", video: "Make a video", other: "Something else" };

/** What a person makes: every need but telling, which becomes places on the plan. */
export const JOB_KINDS = ["design", "signup", "video", "other"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_NAMES: Record<JobKind, string> = { design: "Design", signup: "Sign-up", video: "Video", other: "Something else" };

export { LINE_MAX, LINES_MAX, type ListKey, type Question, type RequestWhen, type TextKey };
export { easter, neededOn, noticeFor, readyBy, tellFrom, weeksFor, type Notice } from "./request-timing";

/** Each need's questions but design's, which are in design-questions.ts. */
const QUESTIONS: Record<Exclude<Need, "design">, Question[]> = {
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

/**
 * What is asked of a need, given the answers so far and whether there is a day to work back from. The one rule for the
 * form, the check on the server and the reading view.
 */
export const questionsFor = (need: Need, given: Given) =>
  (need === "design" ? designQuestions(given) : QUESTIONS[need]).filter((q) => (!q.noDate || given.when !== "date") && (!q.asked || q.asked(given)));

export type Answers = {
  needs: Need[];
  when: RequestWhen;
  time: string;
  place: string;
  text: Partial<Record<TextKey, string>>;
  lists: Partial<Record<ListKey, string[]>>;
  /** Someone else has read it over. */
  readOver: boolean;
};

export const blankAnswers = (): Answers => ({ needs: [], when: "date", time: "", place: "", text: {}, lists: {}, readOver: false });

/** What is stored, made whole. A request from before this form only ever asked for a place on the plan. */
export function readAnswers(stored: unknown, onDate: string | null): Answers {
  const was = (stored ?? {}) as Partial<Answers>;
  const needs = NEEDS.filter((n) => was.needs?.includes(n));
  return { ...blankAnswers(), ...was, needs: needs.length > 0 ? needs : ["tell"], when: onDate ? "date" : was.when === "none" ? "none" : "unsure" };
}

/** Answers as they may be kept: known questions of the needs picked, trimmed. `problems` is by question. */
export function cleanAnswers(input: unknown, when: RequestWhen): { answers: Answers; problems: Record<string, string> } {
  const from = (input ?? {}) as Partial<Answers>;
  const problems: Record<string, string> = {};
  const line = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const needs = NEEDS.filter((n) => Array.isArray(from.needs) && from.needs.includes(n));
  if (needs.length === 0) problems.needs = "Pick at least one.";
  const answers: Answers = { ...blankAnswers(), needs, when, readOver: from.readOver === true };
  if (when === "date") for (const key of ["time", "place"] as const) {
    answers[key] = line(from[key]);
    if (answers[key].length > LINE_MAX) problems[key] = `Keep this under ${LINE_MAX} characters.`;
  }
  const given: Given = { when, text: from.text ?? {}, lists: from.lists ?? {} };
  for (const need of needs)
    for (const q of questionsFor(need, given)) {
      if (q.kind === "many") {
        const sent = given.lists[q.key];
        const found = q.options.filter((o) => Array.isArray(sent) && sent.includes(o.id));
        const picked = (found.some((o) => o.alone) ? found.filter((o) => o.alone) : found).map((o) => o.id);
        if (q.most && picked.length > q.most) problems[q.key] = `Pick up to ${q.most}.`;
        if (picked.length > 0) answers.lists[q.key] = picked;
        else if (q.needed) problems[q.key] = q.needed;
        continue;
      }
      const value = line(given.text[q.key]) || (q.fallback ?? "");
      const max = q.kind === "lines" ? LINES_MAX : LINE_MAX;
      if (!value) {
        // With no date settled, a day to have it by is only a help.
        if (q.needed && !(q.kind === "day" && when === "unsure")) problems[q.key] = q.needed;
        continue;
      }
      if (q.kind === "day" && !isDay(value)) problems[q.key] = "Choose a day.";
      else if (q.kind === "one" && !q.options?.some((o) => o.id === value)) problems[q.key] = q.needed ?? "Pick one.";
      else if (value.length > max) problems[q.key] = `Keep this under ${max} characters.`;
      else answers.text[q.key] = value;
    }
  return { answers, problems };
}

/** One need's answers in words, for whoever reads the request. Empty ones are left out. */
export function told(need: Need, answers: Answers, dayWords: (day: string) => string): { label: string; words: string }[] {
  return questionsFor(need, answers).flatMap((q) => {
    if (q.kind === "many") {
      const picked = (answers.lists[q.key] ?? []).map((id) => q.options.find((o) => o.id === id)?.label ?? id);
      return picked.length > 0 ? [{ label: q.label, words: picked.join(", ") }] : [];
    }
    const value = answers.text[q.key];
    if (!value) return [];
    return [{ label: q.label, words: q.kind === "day" ? dayWords(value) : (q.options?.find((o) => o.id === value)?.label ?? value) }];
  });
}

/* What the asker reads. */

export const statusOf = (row: { state: string; itemId: string | null; waitingOn: string | null; answers: unknown; onDate: string | null }): RequestStatus => {
  const state = row.state as RequestState;
  if (state === "new") return row.waitingOn === "asker" ? "asked" : "sent";
  if (state === "declined") return "declined";
  // Telling people puts it on the plan; when that is gone the item was deleted.
  return row.itemId === null && readAnswers(row.answers, row.onDate).needs.includes("tell") ? "removed" : "planned";
};
