/**
 * Story 22.12: how early staff ask, set in Settings. Shared by the server and the browser. Pure; no database here.
 * A request keeps the ones it was sent under.
 */

export const DEADLINE_KINDS = ["tell", "signup", "event", "series", "shirts", "booklet", "big", "short", "long"] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];

export const SEASONS = ["easter", "school", "christmas"] as const;
export type Season = (typeof SEASONS)[number];

export type Deadlines = {
  /** Weeks before it is needed. */
  weeks: Record<DeadlineKind, number>;
  /** Busy seasons that take one more week, for designs and videos. */
  seasons: Record<Season, boolean>;
  /** A request is answered within this many working days. */
  answerDays: number;
};

export const DEADLINE_WEEKS_MAX = 12;
export const ANSWER_DAYS_MAX = 10;

/**
 * What the church agreed on 2026-12-24: the design team's own time and a week to answer, or a week without them. Requests
 * from before the setting hold none and read these, so a changed agreement is a changed setting, never a change here.
 */
export const DEFAULT_DEADLINES: Deadlines = {
  weeks: { tell: 1, signup: 1, event: 2, series: 3, shirts: 2, booklet: 5, big: 6, short: 3, long: 5 },
  seasons: { easter: true, school: true, christmas: true },
  answerDays: 3,
};

/** The design team's own published time, which the church doesn't set: in words, and in days to compare with. */
export const TEAM_TIME: Partial<Record<DeadlineKind, { words: string; days: number }>> = {
  event: { words: "1 week", days: 7 },
  series: { words: "2 weeks", days: 14 },
  shirts: { words: "1 week, then the shop", days: 7 },
  booklet: { words: "4 weeks", days: 28 },
  big: { words: "5 weeks", days: 35 },
  short: { words: "2 weeks", days: 14 },
  long: { words: "1 month", days: 30 },
};

export const tooShort = (kind: DeadlineKind, weeks: number) => weeks * 7 < (TEAM_TIME[kind]?.days ?? 0);

const whole = (value: unknown, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max;
const group = (value: unknown): Record<string, unknown> => (value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {});

/** All of it as given, or null when anything is missing or out of range. */
export function cleanDeadlines(value: unknown): Deadlines | null {
  const given = group(value), weeks = group(given.weeks), seasons = group(given.seasons);
  if (!DEADLINE_KINDS.every((k) => whole(weeks[k], DEADLINE_WEEKS_MAX))) return null;
  if (!SEASONS.every((s) => typeof seasons[s] === "boolean") || !whole(given.answerDays, ANSWER_DAYS_MAX)) return null;
  return {
    weeks: Object.fromEntries(DEADLINE_KINDS.map((k) => [k, weeks[k]])) as Deadlines["weeks"],
    seasons: Object.fromEntries(SEASONS.map((s) => [s, seasons[s]])) as Deadlines["seasons"],
    answerDays: given.answerDays,
  };
}

/** What is kept, or the first ones when nothing is. */
export const readDeadlines = (kept: unknown): Deadlines => cleanDeadlines(kept) ?? DEFAULT_DEADLINES;
