import { descriptionWords } from "./attachment-brief";
import type { Parts } from "./brief-draft-check";
import { BRIEF_TEXT_MAX, QUESTION_MAX, QUESTIONS_MAX, type BriefFrom, type DraftQuestion, type StoredDraft } from "./design";
import { EDIT_IN, madeLabels, sizeAndDayLines, templateLines } from "./design-brief";
import { piecesOf } from "./design-pieces";
import { sizeWords } from "./design-sizes";
import { LINE_MAX } from "./question";

/**
 * Story 22.15: what the AI is given for a design brief, and "What are you looking for?" put together from its sentences
 * and the asker's own facts. Pure, shared by the server and the browser.
 */

/**
 * Everything that is sent, and nothing else has a place here: no name, email or id, nothing about who fills a template
 * in, no note between staff, no date, time or place field, no file, file name or link. Free text goes as it was written,
 * so a name someone typed into "Tell us about it" goes too.
 */
export type BriefInput = {
  title: string;
  audience: string;
  pieces: string[];
  /** New, a change, or a template and where it is filled in. */
  kind: string;
  about: string;
  lookWords: string[];
  varies: string;
  fix: string;
  words: string;
  size: string;
  /** `made`, `seen` and `used` are the questions from before story 22.14. */
  made: string;
  seen: string;
  used: string[];
  notes: { about: "inspiration" | "a file to use"; note: string }[];
  answered: DraftQuestion[];
};

/** A request from before 22.14 names no pieces. */
export const ALL_OF_IT = "All of it";

/** What is said when there is no draft, by the server and the brief's page alike. */
export const DRAFT_FAILED = "The draft didn’t work. Your brief is as it was.";
export const DRAFT_LIMIT = "That’s enough drafting for now. Try again later.";

const KIND_WORDS: Record<string, string> = { new: "New", change: "A change to one we have", template: "A template we fill in ourselves" };

function kindWords(make = "new", app = ""): string {
  const words = KIND_WORDS[make] ?? "";
  return make === "template" && EDIT_IN[app] ? `${words}, in ${EDIT_IN[app]}` : words;
}

export function briefInput({ what, audience, answers, attachments = [] }: BriefFrom, answered: readonly DraftQuestion[] = []): BriefInput {
  const { text, lists } = answers;
  const old = piecesOf(lists.pieces).length === 0;
  return {
    title: what,
    audience,
    pieces: old ? [ALL_OF_IT] : [...new Set(madeLabels(answers))],
    kind: old ? "" : kindWords(text.make, text.app),
    about: text.about ?? "",
    lookWords: lists.look ?? [],
    varies: text.varies ?? "",
    fix: text.fix ?? "",
    words: text.words ?? "",
    size: sizeWords(answers),
    made: old ? (text.made ?? "") : "",
    seen: old ? (text.seen ?? "") : "",
    used: old ? (lists.used ?? []) : [],
    notes: attachments.filter((a) => a.note).map((a) => ({ about: a.spot === "inspiration" ? "inspiration" : "a file to use", note: a.note })),
    answered: answered.map(({ question, answer }) => ({ question, answer })),
  };
}

/** Whether the request says anything a draft could be made of. */
export function somethingToDraftFrom(from: BriefFrom): boolean {
  const { about, varies, fix, words, made, seen, notes } = briefInput(from);
  return [about, varies, fix, words, made, seen].some(Boolean) || notes.length > 0;
}

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const sentence = (words: string) => (/[.?!]$/.test(words) ? words : `${words}.`);

function whatToMake(input: BriefInput, notes: Parts["notes"]): string {
  if (input.pieces[0] === ALL_OF_IT) {
    const lines = [input.made, notes[ALL_OF_IT]].filter(Boolean).join("\n");
    return lines && `What to make: ${lines}`;
  }
  const items = input.pieces.map((piece) => (notes[piece] ? `${piece}: ${notes[piece]}` : piece));
  return items.length > 1 ? `What to make:\n${items.map((i) => `- ${i}`).join("\n")}` : `What to make: ${items.join("")}`;
}

/** The whole description, or null when it is too long to keep. A part left out by the checks is "". */
export function assembleBrief(from: BriefFrom, input: BriefInput, parts: Parts): string | null {
  const { job, goal, reader, notes, look, avoid } = parts;
  const picked = list(input.lookWords.map((w, i) => (i ? w.toLowerCase() : w)));
  const looked = [picked && sentence(picked), look].filter(Boolean).join(" ");
  const text = [
    job && `The job: ${job}`,
    goal && `What it should do: ${goal}`,
    `Who it is for: ${[input.audience && (reader ? sentence(input.audience) : input.audience), reader].filter(Boolean).join(" ")}`,
    whatToMake(input, notes),
    looked && `The look: ${looked}`,
    avoid && `Please avoid: ${avoid}`,
    [...templateLines(from.answers), ...sizeAndDayLines(from.answers)].filter(Boolean).join("\n"),
    input.answered.map((a) => `${a.question} ${a.answer}`).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
  return text.length > BRIEF_TEXT_MAX ? null : descriptionWords(text, from.attachments ?? [], BRIEF_TEXT_MAX);
}

/** The questions after a draft: the answered ones stay, new ones fill what room is left. */
export const nextQuestions = (answered: readonly DraftQuestion[], asked: readonly string[]): DraftQuestion[] =>
  [...answered, ...asked.map((question) => ({ question, answer: "" }))].slice(0, QUESTIONS_MAX);

/** Questions as they may be kept, or null when they are not ours. */
export function cleanQuestions(input: unknown): DraftQuestion[] | null {
  if (!Array.isArray(input) || input.length > QUESTIONS_MAX) return null;
  const clean = input.map((q) => ({ question: typeof q?.question === "string" ? q.question.trim() : "", answer: typeof q?.answer === "string" ? q.answer.trim() : null }));
  const fits = clean.every((q) => q.question && q.question.length <= QUESTION_MAX && q.answer !== null && q.answer.length <= LINE_MAX);
  return fits ? (clean as DraftQuestion[]) : null;
}

/** What a save keeps beside the brief, or null when it may not be kept. */
export function cleanDraft(input: unknown): StoredDraft | null {
  const { before, questions } = (input ?? {}) as { before?: unknown; questions?: unknown };
  const clean = cleanQuestions(questions);
  if (!clean || (before !== undefined && (typeof before !== "string" || before.length > BRIEF_TEXT_MAX))) return null;
  return { ...(before === undefined ? {} : { before }), questions: clean };
}
