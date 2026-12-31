import { digitsIn, hasLinkOrMarkup, repairText, wordCount } from "@/data/core/model-words";
import type { BriefInput } from "./brief-draft";
import { QUESTION_MAX, QUESTIONS_MAX } from "./design";

/**
 * Story 22.15: the check of the AI's answer. What can safely be repaired is, then each part is held to what was sent.
 * The checks lower the risk and do not prove a sentence true, which is why a person reads it. Pure.
 */

export const PART_MAX = 400;
/** All the parts together, without the questions. */
export const WORDS_MAX = 200;

/** A part that may be used: "" is one left empty, or left out. */
export type Parts = { job: string; goal: string; reader: string; notes: Record<string, string>; look: string; avoid: string; questions: string[] };
/** One answer checked: null is a part it got wrong. */
export type Checked = { job: string | null; goal: string | null; reader: string | null; notes: Record<string, string | null>; look: string | null; avoid: string | null; questions: string[] | null; reasons: string[] };

const WHEN = /\b(?:january|february|april|june|july|august|september|october|november|december|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?=s?\b)/gi;
/** "may" and "march" are ordinary words until they start with a capital. */
const WHEN_CAPITAL = /\b(?:May|March)\b/g;
const NUMBER_WORDS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", hundred: "100", thousand: "1000" };
const NUMBER_WORD = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join("|")})s?\\b`, "gi");
const COLOR = /\b(red|blue|green|yellow|orange|purple|pink|brown|black|white|gray|grey|gold|silver|teal|navy)s?\b/gi;
const MARKUP = /@|`|__|^\s*(?:[-*•]|#+|\d+\.)\s|(?:^|\s)\*\S[^*\n]*\*/m;
const QUOTED = [/["“]([^"“”]+)["”]/g, /(?<![\p{L}\p{N}])['‘]([^'‘’]{2,}?)['’](?![\p{L}\p{N}])/gu];

/** A word as it is compared: no possessive, no case. */
const plain = (word: string) => word.toLowerCase().replace(/['’]s?$/, "");
const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’]\p{L}+)*['’]?/gu) ?? [];

type Source = { text: string; words: Set<string>; digits: Set<string> };

function sourceOf({ answered, notes, pieces, lookWords, used, ...fields }: BriefInput): Source {
  const text = [...Object.values(fields), ...pieces, ...lookWords, ...used, ...notes.map((n) => n.note), ...answered.flatMap((a) => [a.question, a.answer])].join("\n");
  return { text, words: new Set(wordsOf(text).map(plain)), digits: new Set(digitsIn(text)) };
}

const has = (source: Source, word: string) => source.words.has(plain(word)) || source.words.has(plain(word).replace(/s$/, "")) || source.words.has(`${plain(word)}s`);

/** Capitalized words that do not start a sentence: a made-up name or place shows here. */
function capitals(text: string): string[] {
  return text.split(/(?<=[.?!]["'”’)]?)\s+|\n+/).flatMap((line) =>
    wordsOf(line)
      .slice(1)
      .filter((w) => /^\p{Lu}/u.test(w) && !/^I(['’]|$)/.test(w)),
  );
}

/** Why a part can't be used, or null. A question may count in words ("two sides"), but not in digits. */
function missIn(name: string, text: string, max: number, source: Source, isQuestion: boolean): string | null {
  if (text.length > max) return `${name} is too long: keep it under ${max} characters.`;
  if (hasLinkOrMarkup(text) || MARKUP.test(text)) return `${name} has a link, address, hashtag or markup. Write plain words only.`;
  const number = digitsIn(text).find((n) => !source.digits.has(n));
  if (number) return `${name} has the number ${number}, which isn't in the input.`;
  const counted = [...(isQuestion ? [] : text.matchAll(NUMBER_WORD))].map((m) => m[1].toLowerCase()).find((w) => !has(source, w) && !source.digits.has(NUMBER_WORDS[w]));
  if (counted) return `${name} has the number "${counted}", which isn't in the input.`;
  const when = [...(text.match(WHEN) ?? []), ...(text.match(WHEN_CAPITAL) ?? [])].find((w) => !has(source, w));
  if (when) return `${name} names ${when}, which isn't in the input.`;
  const made = capitals(text).find((w) => !has(source, w));
  if (made) return `${name} has the name "${made}", which isn't in the input.`;
  const quoted = QUOTED.flatMap((q) => [...text.matchAll(q)].map((m) => m[1])).find((q) => !source.text.includes(q));
  if (quoted) return `${name} quotes words that aren't in the input.`;
  const color = [...text.matchAll(COLOR)].map((m) => m[1]).find((c) => !has(source, c));
  if (color) return `${name} names the color ${color}, which isn't in the input.`;
  return null;
}

const same = (question: string) => wordsOf(question).join(" ").toLowerCase();
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const FIELDS = ["job", "goal", "reader", "pieces", "look", "avoid", "questions"];

export function checkAnswer(answer: unknown, input: BriefInput): Checked {
  const source = sourceOf(input);
  const reasons: string[] = [];
  const got = isRecord(answer) ? answer : {};
  if (FIELDS.some((f) => !(f in got)) || Object.keys(got).some((k) => !FIELDS.includes(k))) reasons.push("The answer didn't match the format. Fill every field, and add no others.");
  /** A repaired part, or null with why not. */
  const part = (name: string, value: unknown, { max = PART_MAX, needed = false, isQuestion = false } = {}): string | null => {
    const text = typeof value === "string" ? repairText(value) : null;
    const miss = text === null || (needed && !text) ? `${name} is missing.` : missIn(name, text, max, source, isQuestion);
    if (miss) reasons.push(miss);
    return miss ? null : text;
  };
  const notes: Checked["notes"] = {};
  for (const item of Array.isArray(got.pieces) ? got.pieces : []) {
    const piece = isRecord(item) ? item.piece : null;
    if (!isRecord(item) || typeof piece !== "string" || !input.pieces.includes(piece) || Object.keys(item).length > 2) reasons.push("Use only the pieces listed, each with its note.");
    else if (!(piece in notes)) notes[piece] = part(`The note for ${piece}`, item.note);
  }
  let questions: string[] | null = null;
  if (Array.isArray(got.questions)) {
    if (got.questions.length > QUESTIONS_MAX) reasons.push(`Ask at most ${QUESTIONS_MAX} questions.`);
    const answered = new Set(input.answered.map((a) => same(a.question)));
    questions = got.questions.slice(0, QUESTIONS_MAX).flatMap((value) => {
      // One already answered is dropped, with nothing to say about it.
      if (typeof value === "string" && answered.has(same(value))) return [];
      const text = part("A question", value, { max: QUESTION_MAX, needed: true, isQuestion: true });
      if (text !== null && !text.endsWith("?")) reasons.push("Each question ends with a question mark.");
      return text?.endsWith("?") ? [text] : [];
    });
  }
  const checked = {
    job: part("job", got.job, { needed: true }),
    goal: part("goal", got.goal),
    reader: part("reader", got.reader),
    notes,
    look: part("look", got.look),
    avoid: part("avoid", got.avoid),
    questions,
    reasons,
  };
  const total = wordCount([checked.job, checked.goal, checked.reader, checked.look, checked.avoid, ...Object.values(notes)].join(" "));
  if (total >= WORDS_MAX) reasons.push(`It is ${total} words. Keep everything together under 150 words.`);
  return checked;
}

/**
 * The parts to use from the last answer, each it got wrong taken from the one before where that was right, and what is
 * wrong in both left out. Null when there is no `job`: the draft failed. Too long, the lesser parts go.
 */
export function usableParts(last: Checked, before?: Checked): Parts | null {
  const job = last.job ?? before?.job;
  if (!job) return null;
  const names = new Set([...Object.keys(before?.notes ?? {}), ...Object.keys(last.notes)]);
  const parts: Parts = {
    job,
    goal: last.goal ?? before?.goal ?? "",
    reader: last.reader ?? before?.reader ?? "",
    notes: Object.fromEntries([...names].map((n) => [n, last.notes[n] ?? before?.notes[n] ?? ""])),
    look: last.look ?? before?.look ?? "",
    avoid: last.avoid ?? before?.avoid ?? "",
    questions: last.questions ?? before?.questions ?? [],
  };
  const long = () => wordCount([parts.job, parts.goal, parts.reader, parts.look, parts.avoid, ...Object.values(parts.notes)].join(" ")) >= WORDS_MAX;
  for (const key of ["avoid", "look", "reader"] as const) if (long()) parts[key] = "";
  for (const name of Object.keys(parts.notes).reverse()) if (long()) parts.notes[name] = "";
  if (long()) parts.goal = "";
  return long() ? null : parts;
}
