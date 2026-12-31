import { addDays, weekdayOf } from "./days";
import { type Deadlines, type Season } from "./deadlines";
import { designKinds } from "./design-kinds";
import type { Answers, Need } from "./request";
import { askedDay, type JobKind } from "./request-jobs";

/** Story 22.5: how early to ask, and by when something is made, by the church's own times (deadlines.ts). Pure. */

export function weeksFor(need: Need, answers: Answers, { weeks }: Deadlines): number {
  if (need === "design") return Math.max(...designKinds(answers).map((kind) => weeks[kind]));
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
  // A day the asker gave wins, also when the event has a date.
  const own = need === "tell" || need === "signup" || need === "event" ? undefined : askedDay(need, answers);
  if (own) return own;
  // Something is made for the telling when there is any, and for the day itself when there is not.
  return answers.needs.includes("tell") ? (tellFrom(answers, onDate, today, deadlines) ?? onDate) : onDate;
}

export type Notice = { weeks: number; needed: string; safe: string; season: string | null; late: boolean };

/** Whether there is time enough, and a safer day when there is not. It never stops anyone. */
export function noticeFor(need: Need, answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): Notice | null {
  const needed = neededOn(need, answers, onDate, today, deadlines);
  // Nothing is set for how early the other kinds are asked.
  if (!needed || !["tell", "design", "signup", "video"].includes(need)) return null;
  const weeks = weeksFor(need, answers, deadlines);
  const usual = addDays(today, weeks * 7);
  const season = need === "design" || need === "video" ? busy(today, usual, deadlines.seasons) : null;
  const safe = season ? addDays(usual, 7) : usual;
  return { weeks, needed, safe, season, late: needed < safe };
}

/** The day to have something made by: a working day a few days before it is needed, and never a day gone by. */
export function readyBy(kind: JobKind, answers: Answers, onDate: string | null, today: string, deadlines: Deadlines): string | null {
  // On the new form the day asked for is the day, for a design and its printing alike.
  const asked = answers.form === 2 ? askedDay(kind, answers) : undefined;
  if (asked) return asked < today ? today : asked;
  // A meeting has the times they could, not a day.
  if (kind === "event") return null;
  const needed = neededOn(kind, answers, onDate, today, deadlines);
  if (!needed) return null;
  const early = answers.when === "date" || answers.needs.includes("tell") ? addDays(needed, kind === "signup" ? -2 : -4) : needed;
  const weekend = { 0: 2, 6: 1 }[weekdayOf(early)] ?? 0;
  const day = addDays(early, early === needed ? 0 : -weekend);
  return day < today ? today : day;
}
