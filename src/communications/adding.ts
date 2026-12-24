import { addDays, dayInWeek, longDay, monthDay, weekStart } from "./days";
import type { PlaceRule } from "./model";
import { partOf, together } from "./parts";

/** Story 22.11: something put straight on the plan. Where it can go, and the day each place starts on. Pure. */

/** A part of a channel to choose: one of its places, or all of them at once. */
export type Part = { label: string; places: PlaceRule[] };

/** The usual choice first: all of them together, unless one stands in for another (the featured email), and that one last. */
export function partsOf(places: PlaceRule[], channel: string): Part[] {
  const each = [...places].sort((a, b) => Number(!!a.insteadOf) - Number(!!b.insteadOf)).map((p): Part => ({ label: partOf(p.name, channel) || p.name, places: [p] }));
  return places.length > 1 && !places.some((p) => p.insteadOf) ? [{ label: together(each.map((p) => p.label)), places }, ...each] : each;
}

const usedIn = (counts: Record<string, number>, place: PlaceRule, day: string) => counts[`${place.id}:${weekStart(day)}`] ?? 0;
const hasRoom = (places: PlaceRule[], counts: Record<string, number>, day: string) => places.every((p) => p.spots === null || usedIn(counts, p, day) < p.spots);

const AHEAD = 52;

/** The next usual day from `from` on with room in every one of these places; with none in a year, simply the next. */
export function nextFree(places: PlaceRule[], counts: Record<string, number>, from: string): string {
  const weekday = places[0]?.weekday ?? null;
  // A place with no day of its own is ready by a day a person chooses.
  if (weekday === null) return addDays(from, 7);
  const days = Array.from({ length: AHEAD + 1 }, (_, i) => dayInWeek(addDays(weekStart(from), 7 * i), weekday)).filter((d) => d >= from);
  return days.find((d) => hasRoom(places, counts, d)) ?? days[0]!;
}

/** What to say under a day: which weekday it is, and whether it or the usual ones before it are full. */
export function dayNote(places: PlaceRule[], counts: Record<string, number>, from: string, day: string): { words: string; full: boolean } {
  const full = !hasRoom(places, counts, day);
  if (full) return { words: `${longDay(day)}. That week is already full.`, full };
  const weekday = places[0]?.weekday ?? null;
  const next = weekday === null ? day : dayInWeek(weekStart(from), weekday);
  const usual = next < from ? addDays(next, 7) : next;
  if (day <= usual || hasRoom(places, counts, usual) || nextFree(places, counts, from) !== day) return { words: longDay(day), full };
  return { words: `${longDay(day)}. ${addDays(usual, 7) === day ? `${monthDay(usual)} is full.` : "The weeks before are full."}`, full };
}
