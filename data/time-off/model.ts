import { addDays, monthDay, shortDay, weekdayOf, WEEKDAY_NAMES, weekStart } from "@/data/communications/days";
import { firstNameOrAll } from "@/data/core/first-name";

/** Time off (epic 24): words and days, for the pages and the access layer. Days are the church's, `YYYY-MM-DD`. */

export const parts = ["all", "morning", "afternoon"] as const;
export type Part = (typeof parts)[number];
export type State = "asked" | "yes" | "no" | "cancelled";
export const NOTE_MAX = 500;
export const REASON_MAX = 500;
/** How far ahead someone can ask, in days. */
export const AHEAD_MAX = 366;
/** How long a yes can be undone. The message that offers it is gone much sooner. */
export const UNDO_MS = 5 * 60_000;

export type Days = { first: string; last: string; part: Part };
/** Someone off, or asking to be. */
export type Off = Days & { id: string; who: string; name: string; asked: boolean };

/**
 * What a bar calls each person: the first name, and where two people share it, with the first letter of the last
 * ("Sam O."), or the whole name if that is the same too.
 */
export function barNames(people: { who: string; name: string }[]): Map<string, string> {
  const names = new Map(people.map((p) => [p.who, p.name]));
  const initial = (name: string) => {
    const words = name.trim().split(/\s+/);
    return words.length > 1 ? `${words[0]} ${words.at(-1)![0]}.` : words[0]!;
  };
  const shared = (of: (name: string) => string, name: string) => [...names.values()].filter((n) => of(n) === of(name)).length > 1;
  return new Map([...names].map(([who, name]) => [who, !shared(firstNameOrAll, name) ? firstNameOrAll(name) : !shared(initial, name) ? initial(name) : name]));
}

/** Whether two stretches share any time: a morning and an afternoon of one day do not. */
export const meets = (a: Days, b: Days): boolean => a.first <= b.last && b.first <= a.last && (a.part === "all" || b.part === "all" || a.part === b.part);

const year = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? "" : `, ${day.slice(0, 4)}`);
const partWords = (part: Part) => (part === "all" ? "" : `, ${part}`);

/** "July 12 to 16", "July 30 to August 3", "Thursday, July 8, morning"; the year only where it is not this one. */
export function daysWords({ first, last, part }: Days, today: string): string {
  if (first === last) return `${WEEKDAY_NAMES[weekdayOf(first)]}, ${monthDay(first)}${year(first, today)}${partWords(part)}`;
  const end = first.slice(0, 7) === last.slice(0, 7) ? String(Number(last.slice(8))) : monthDay(last);
  return `${monthDay(first)}${first.slice(0, 4) === last.slice(0, 4) ? "" : year(first, today)} to ${end}${year(last, today)}`;
}

/** "Mon, July 12 to Fri, July 16", as a list has it. */
export function rowWords({ first, last }: Days): string {
  const day = (d: string) => `${WEEKDAY_NAMES[weekdayOf(d)].slice(0, 3)}, ${monthDay(d)}`;
  return first === last ? day(first) : `${day(first)} to ${day(last)}`;
}

export const listWords = (words: string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** The days of `ask` on which any of these is off too: the first and the last. */
function shared(ask: Days, others: Days[]) {
  const from = others.map((o) => (o.first > ask.first ? o.first : ask.first)).sort()[0]!;
  const to = others.map((o) => (o.last < ask.last ? o.last : ask.last)).sort().at(-1)!;
  return { from, to };
}

/** "2 others are off, Wednesday to Friday". Weekdays inside one week, else dates. Null: nobody is. */
export function overlapWords(ask: Days, others: Off[]): string | null {
  const off = others.filter((o) => !o.asked && meets(ask, o));
  if (off.length === 0) return null;
  const people = new Set(off.map((o) => o.who)).size;
  const { from, to } = shared(ask, off);
  const day = weekStart(ask.first) === weekStart(ask.last) ? (d: string) => WEEKDAY_NAMES[weekdayOf(d)] : shortDay;
  return `${people === 1 ? `${firstNameOrAll(off[0]!.name)} is` : `${people} others are`} off, ${from === to ? day(from) : `${day(from)} to ${day(to)}`}`;
}

/** The Mondays of the weeks of `ask` in which someone else is off or has asked. */
export function weeksToShow(ask: Days, others: Off[]): string[] {
  const near = others.filter((o) => meets(ask, o));
  const weeks: string[] = [];
  for (let week = weekStart(ask.first); week <= ask.last; week = addDays(week, 7)) {
    const there = { first: week > ask.first ? week : ask.first, last: addDays(week, 6) < ask.last ? addDays(week, 6) : ask.last };
    if (near.some((o) => o.first <= there.last && o.last >= there.first)) weeks.push(week);
  }
  return weeks;
}

export type Person = { id: string; name: string; active: boolean };
/**
 * Who `personId`'s request waits for: the approver, while they can sign in. Nobody answers their own; the approver's days
 * never wait. Null: it waits until an admin chooses someone.
 */
export const waitsFor = (personId: string, approver: Person): Person | null => (approver.active && approver.id !== personId ? approver : null);

/** "Waiting for Avery". */
export function waitingWords(personId: string, approver: Person): string {
  const who = waitsFor(personId, approver);
  return who ? `Waiting for ${firstNameOrAll(who.name)}` : "Waiting until someone is chosen to answer";
}

/** Who can read a person's note. */
export function readersWords(personId: string, approver: Person): string {
  const who = waitsFor(personId, approver);
  return who ? `Only ${firstNameOrAll(who.name)} sees it.` : "Only whoever is chosen to answer sees it.";
}
