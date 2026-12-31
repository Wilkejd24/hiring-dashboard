import { isDay } from "./days";
import { designQuestions } from "./design-questions";
import { NEEDS, OLDER_NEEDS, type Need } from "./kinds";
import { OTHER_QUESTIONS, PROMOTION_QUESTIONS, SIGNUP_QUESTIONS, VIDEO_QUESTIONS } from "./kind-questions";
import { OLDER_QUESTIONS } from "./older-questions";
import { PRINT_QUESTIONS } from "./print-questions";
import { EVENT_QUESTIONS, WEBSITE_QUESTIONS } from "./site-and-event-questions";
import type { RequestState, RequestStatus } from "./model";
import { LINE_MAX, LINES_MAX, type Given, type ListKey, type Question, type RequestWhen, type TextKey } from "./question";

/**
 * Stories 22.5 and 22.6: the one form everything starts from. The questions, their examples and what
 * is kept, shared by the server and the browser. Pure; no database here.
 */

export { ALONE, kindOf, KINDS, NEED_LABELS, NEEDS, OLDER_LABELS, OLDER_NEEDS, type Need } from "./kinds";
export { JOB_KINDS, JOB_NAMES, jobsFor, type JobKind } from "./request-jobs";
export { LINE_MAX, LINES_MAX, type ListKey, type Question, type RequestWhen, type TextKey };
export { easter, neededOn, noticeFor, readyBy, tellFrom, weeksFor, type Notice } from "./request-timing";

const FORM_QUESTIONS: Record<Exclude<Need, "design">, Question[]> = {
  tell: PROMOTION_QUESTIONS,
  signup: SIGNUP_QUESTIONS,
  video: VIDEO_QUESTIONS,
  print: PRINT_QUESTIONS,
  web: WEBSITE_QUESTIONS,
  event: EVENT_QUESTIONS,
  other: OTHER_QUESTIONS,
};

/** A request from before story 22.16 keeps the questions it answered. The new kinds were not there to answer. */
const setOf = (need: Need, given: Given): Question[] => {
  if (need === "design") return designQuestions(given);
  return given.form === 2 ? FORM_QUESTIONS[need] : ((OLDER_QUESTIONS as Partial<Record<Need, Question[]>>)[need] ?? []);
};

/**
 * What is asked of a need, given the answers so far and whether there is a day to work back from. The one rule for the
 * form, the check on the server and the reading view.
 */
export const questionsFor = (need: Need, given: Given) =>
  setOf(need, given).filter((q) => (!q.noDate || given.when !== "date") && (!q.asked || q.asked(given)));

export type Answers = {
  /** 2: sent with the form of story 22.16. Without it, the one before. */
  form?: 2;
  /** The kind picked first, for the bar over the form. */
  first?: Need;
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
  const needs = was.form === 2 ? (was.needs ?? []).filter((n) => NEEDS.includes(n)) : OLDER_NEEDS.filter((n) => was.needs?.includes(n));
  return { ...blankAnswers(), ...was, needs: needs.length > 0 ? needs : ["tell"], when: onDate ? "date" : was.when === "none" ? "none" : "unsure" };
}

/**
 * Answers as they may be kept: known questions of the needs picked, trimmed. `problems` is by question, and by
 * `attachments-<spot>` for a file that is missing. `files`: the spots that have something in them. `days`: the new form
 * takes no day before `today`, except one a request being changed already has in `kept`.
 */
export function cleanAnswers(input: unknown, when: RequestWhen, files: readonly string[] = [], days?: { today: string; kept?: Answers["text"] }): { answers: Answers; problems: Record<string, string> } {
  const from = (input ?? {}) as Partial<Answers>;
  const problems: Record<string, string> = {};
  const line = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const form = from.form === 2 ? 2 : undefined;
  const sentNeeds = Array.isArray(from.needs) ? from.needs : [];
  // The new form keeps them in the order they were picked.
  const needs = form ? [...new Set(sentNeeds.filter((n) => NEEDS.includes(n)))] : OLDER_NEEDS.filter((n) => sentNeeds.includes(n));
  if (needs.length === 0) problems.needs = "Pick at least one.";
  const answers: Answers = { ...blankAnswers(), needs, when, readOver: from.readOver === true };
  if (form) {
    answers.form = form;
    answers.first = from.first && needs.includes(from.first) ? from.first : needs[0];
  }
  if (when === "date") for (const key of ["time", "place"] as const) {
    answers[key] = line(from[key]);
    if (answers[key].length > LINE_MAX) problems[key] = `Keep this under ${LINE_MAX} characters.`;
  }
  const given: Given = { form, when, text: from.text ?? {}, lists: from.lists ?? {} };
  for (const need of needs)
    for (const q of questionsFor(need, given)) {
      if (q.kind === "file") {
        if (q.tick && given.text[q.key] === "yes") answers.text[q.key] = "yes";
        else if (q.needed && !files.includes(q.spot)) problems[`attachments-${q.spot}`] = q.needed;
        continue;
      }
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
        // On the older form, with no date settled, a day to have it by is only a help.
        if (q.needed && !(!form && q.kind === "day" && when === "unsure")) problems[q.key] = q.needed;
        continue;
      }
      if (q.kind === "day" && !isDay(value)) problems[q.key] = "Choose a day.";
      else if (q.kind === "day" && form && days && value < days.today && value !== days.kept?.[q.key]) problems[q.key] = "That day has gone by. Choose another.";
      else if (q.kind === "one" && !q.options?.some((o) => o.id === value)) problems[q.key] = q.needed ?? "Pick one.";
      else if (q.count && !/^[1-9]\d*$/.test(value.replaceAll(",", ""))) problems[q.key] = q.needed!;
      else if (value.length > max) problems[q.key] = `Keep this under ${max} characters.`;
      else answers.text[q.key] = value;
    }
  return { answers, problems };
}

/** One need's answers in words, for whoever reads the request. Empty ones are left out. */
export function told(need: Need, answers: Answers, dayWords: (day: string) => string): { label: string; words: string }[] {
  return questionsFor(need, answers).flatMap((q) => {
    // Files have lists of their own; only the tick is words.
    if (q.kind === "file") return q.tick && answers.text[q.key] === "yes" ? [{ label: q.label, words: q.tick }] : [];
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
