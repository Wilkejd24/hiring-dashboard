import { addDays, isDay, weekdayOf } from "./days";
import { type DeadlineKind, type Deadlines, type Season } from "./deadlines";
import type { RequestState, RequestStatus } from "./model";

/**
 * Stories 22.5 and 22.6: the one form everything starts from. The questions, their examples, how early to ask and what
 * is kept, shared by the server and the browser. Pure; no database here.
 */

export const NEEDS = ["tell", "design", "signup", "video", "other"] as const;
export type Need = (typeof NEEDS)[number];
export const NEED_LABELS: Record<Need, string> = { tell: "Tell people about it", design: "Design something", signup: "Let people sign up", video: "Make a video", other: "Something else" };

/** What a person makes: every need but telling, which becomes places on the plan. */
export const JOB_KINDS = ["design", "signup", "video", "other"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_NAMES: Record<JobKind, string> = { design: "Design", signup: "Sign-up", video: "Video", other: "Something else" };

export type RequestWhen = "date" | "unsure" | "none";
type Option = { id: string; label: string };

export type TextKey =
  | "why" | "action" | "cost" | "contact" | "tellFrom"
  | "size" | "made" | "seen" | "words" | "dims" | "links" | "designBy" | "designWhy"
  | "closes" | "spots" | "askThem"
  | "videoKind" | "video" | "videoBy"
  | "other" | "otherBy";
export type ListKey = "used" | "look";

export type Question = {
  /** No longer asked (story 22.13). An answer already given is still read, shown and kept. */
  retired?: boolean;
  label: string;
  /** After the label, in a lighter voice. */
  aside?: string;
  /** Under the label: how to think about it. */
  hint?: string;
  example?: string;
  /** What to say when it is left empty. No line: it may be. */
  needed?: string;
  /** Asked only when there is no event date to work back from. */
  noDate?: boolean;
} & ({ kind: "line" | "lines" | "day" | "one"; key: TextKey; options?: Option[] } | { kind: "many"; key: ListKey; options: Option[]; most?: number });

export const LINE_MAX = 200;
export const LINES_MAX = 1000;

const same = (...labels: string[]): Option[] => labels.map((label) => ({ id: label, label }));

export const QUESTIONS: Record<Need, Question[]> = {
  tell: [
    { kind: "lines", key: "why", label: "Why would someone want to come?", hint: "Say what they get out of it.", example: "A warm meal and an easy way to meet the people you sit near on Sunday.", needed: "Give one good reason." },
    { kind: "line", key: "action", label: "What is the one thing they should do?", example: "Sign up to bring a soup", needed: "Name one thing. If there are two, pick the first step." },
    { kind: "line", key: "cost", label: "What does it cost?", example: "Free" },
    { kind: "line", key: "contact", label: "Who can answer questions?", example: "Sam, at the front desk" },
    { kind: "day", key: "tellFrom", label: "When should we start telling people?", aside: "If you know" },
  ],
  design: [
    {
      kind: "one", key: "size", label: "What kind of job is it?", needed: "Pick the closest one.",
      options: [{ id: "event", label: "One event or one piece" }, { id: "series", label: "A sermon series" }, { id: "shirts", label: "Shirts" }, { id: "booklet", label: "A booklet" }, { id: "big", label: "Something big, like Easter or VBS" }],
    },
    { kind: "lines", key: "made", label: "What do you need made?", hint: "List every piece now, so they all match.", example: "A slide, an invitation card and a picture for social.", needed: "List what you need made." },
    { kind: "many", key: "used", label: "Where will it be used?", options: same("Slides", "Social", "Something printed", "A logo", "Not sure"), needed: "Pick at least one. “Not sure” is fine." },
    { kind: "lines", key: "seen", label: "Who will see it, and what do you want them to feel or do?", example: "Neighbors who have never been here. Feel welcome, and come hungry.", needed: "Say who will see it and what it should do." },
    { kind: "many", key: "look", label: "Which words fit the look?", aside: "Up to three", options: same("Warm", "Bold", "Peaceful", "Modern", "Playful", "Classic", "Simple", "Elegant"), most: 3 },
    { kind: "lines", key: "words", label: "What exact words must be on it?", hint: "Keep it to one main message. Check names, dates and spelling.", example: "Soup Supper. February 21, 5:00 PM. Fellowship hall." },
    { kind: "line", key: "dims", label: "What size?", aside: "If you know", example: "Poster, or 5 by 7 inches" },
    { kind: "line", key: "links", label: "A link to something you like", aside: "If you have one", hint: "A picture, or something we made before. Say what you like about it.", example: "https://…  I like the colors", retired: true },
    { kind: "day", key: "designBy", label: "When do you need it?", needed: "Choose a day.", noDate: true },
    { kind: "line", key: "designWhy", label: "Why that day?", hint: "It helps us know what can move.", example: "New families start that Sunday", noDate: true },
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

/** The questions of a need, given whether there is a day to work back from. */
export const questionsFor = (need: Need, when: RequestWhen) => QUESTIONS[need].filter((q) => !q.noDate || when !== "date");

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
  for (const need of needs)
    for (const q of questionsFor(need, when)) {
      if (q.kind === "many") {
        const given = from.lists?.[q.key];
        const picked = q.options.map((o) => o.id).filter((id) => Array.isArray(given) && given.includes(id));
        if (q.most && picked.length > q.most) problems[q.key] = `Pick up to ${q.most}.`;
        if (picked.length > 0) answers.lists[q.key] = picked;
        else if (q.needed) problems[q.key] = q.needed;
        continue;
      }
      const value = line(from.text?.[q.key]);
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
  return questionsFor(need, answers.when).flatMap((q) => {
    if (q.kind === "many") {
      const picked = answers.lists[q.key] ?? [];
      return picked.length > 0 ? [{ label: q.label, words: picked.join(", ") }] : [];
    }
    const value = answers.text[q.key];
    if (!value) return [];
    return [{ label: q.label, words: q.kind === "day" ? dayWords(value) : (q.options?.find((o) => o.id === value)?.label ?? value) }];
  });
}

/* How early to ask, by the church's own times (deadlines.ts). */

const DESIGN_KINDS: Record<string, DeadlineKind> = { event: "event", series: "series", shirts: "shirts", booklet: "booklet", big: "big" };

export function weeksFor(need: Need, answers: Answers, { weeks }: Deadlines): number {
  if (need === "design") return weeks[DESIGN_KINDS[answers.text.size ?? "event"] ?? "event"];
  if (need === "video") return weeks[answers.text.videoKind === "long" ? "long" : "short"];
  return need === "signup" ? weeks.signup : weeks.tell;
}

/** Easter Sunday (the usual Gregorian reckoning). */
export function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** The design team's busy seasons, which take one more week unless Settings says not. */
function busy(from: string, to: string, counted: Deadlines["seasons"]): string | null {
  for (const year of [Number(from.slice(0, 4)), Number(to.slice(0, 4))]) {
    const seasons: [Season, string, string, string][] = [
      ["christmas", "the holidays", `${year}-12-15`, `${year + 1}-01-01`],
      ["christmas", "the holidays", `${year - 1}-12-15`, `${year}-01-01`],
      ["easter", "Easter", addDays(easter(year), -14), easter(year)],
      ["school", "back to school", `${year}-08-10`, `${year}-08-31`],
    ];
    for (const [season, name, start, end] of seasons) if (counted[season] && start <= to && end >= from) return name;
  }
  return null;
}

/** The day telling starts: the one asked for, or three weeks before, and never sooner than the time telling takes if that fits. */
export function tellFrom(answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): string | null {
  if (answers.text.tellFrom) return answers.text.tellFrom;
  if (!onDate) return null;
  const usual = addDays(onDate, -21), soonest = addDays(today, deadlines.weeks.tell * 7);
  return usual >= soonest ? usual : soonest <= onDate ? soonest : onDate;
}

/** The day a need has to be there, or null when nothing says. */
export function neededOn(need: Need, answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): string | null {
  const own = need === "design" ? answers.text.designBy : need === "video" ? answers.text.videoBy : need === "other" ? answers.text.otherBy : undefined;
  if (own && answers.when !== "date") return own;
  // Something is made for the telling when there is any, and for the day itself when there is not.
  return answers.needs.includes("tell") ? (tellFrom(answers, onDate, today, deadlines) ?? onDate) : onDate;
}

export type Notice = { weeks: number; needed: string; safe: string; season: string | null; late: boolean };

/** Whether there is time enough, and a safer day when there is not. It never stops anyone. */
export function noticeFor(need: Need, answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): Notice | null {
  const needed = neededOn(need, answers, onDate, today, deadlines);
  if (!needed || need === "other") return null;
  const weeks = weeksFor(need, answers, deadlines);
  const usual = addDays(today, weeks * 7);
  const season = need === "design" || need === "video" ? busy(today, usual, deadlines.seasons) : null;
  const safe = season ? addDays(usual, 7) : usual;
  return { weeks, needed, safe, season, late: needed < safe };
}

/** The day to have something made by: a working day a few days before it is needed, and never a day gone by. */
export function readyBy(kind: JobKind, answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): string | null {
  const needed = neededOn(kind, answers, onDate, today, deadlines);
  if (!needed) return null;
  const early = answers.when === "date" || answers.needs.includes("tell") ? addDays(needed, kind === "signup" ? -2 : -4) : needed;
  const weekend = { 0: 2, 6: 1 }[weekdayOf(early)] ?? 0;
  const day = addDays(early, early === needed ? 0 : -weekend);
  return day < today ? today : day;
}

/* What the asker reads. */

export const statusOf = (row: { state: string; itemId: string | null; waitingOn: string | null; answers: unknown; onDate: string | null }): RequestStatus => {
  const state = row.state as RequestState;
  if (state === "new") return row.waitingOn === "asker" ? "asked" : "sent";
  if (state === "declined") return "declined";
  // Telling people puts it on the plan; when that is gone the item was deleted.
  return row.itemId === null && readAnswers(row.answers, row.onDate).needs.includes("tell") ? "removed" : "planned";
};
