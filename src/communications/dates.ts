import { addDays, listDays, WEEKDAY_NAMES, weekdayOf } from "./days";
import type { Level, PlaceRule, Timing } from "./model";

/**
 * Story 22.1: from what an item is (an event date, or a start day and a number of weeks), a level and today, the days
 * each place gets. Pure. Days already past are left out and counted, so the person can be told what no longer fits.
 */

export type PlannedPlace = { placeId: string; days: string[]; missed: number };

/** The last `count` days of `weekday` strictly before `date`, oldest first: an event's own day is not one. */
function lastBefore(date: string, weekday: number, count: number): string[] {
  const back = (weekdayOf(date) - weekday + 7) % 7 || 7;
  return Array.from({ length: count }, (_, i) => addDays(date, -back - 7 * (count - 1 - i)));
}

/** The first `count` days of `weekday` on or after `start`. */
function firstFrom(start: string, weekday: number, count: number): string[] {
  const forward = (weekday - weekdayOf(start) + 7) % 7;
  return Array.from({ length: count }, (_, i) => addDays(start, forward + 7 * i));
}

export function planDates(places: PlaceRule[], timing: Timing, level: Level, today: string): PlannedPlace[] {
  const used = places.filter((p) => p.inUse && p.weekday !== null && (p.weeks[level] ?? 0) > 0);
  // How long the whole promotion is: the featured email comes at the start of it.
  const longest = Math.max(0, ...used.map((p) => p.weeks[level]!));
  const planned = used.map((p): PlannedPlace => {
    const rule = p.weeks[level]!;
    const count = timing.kind === "ongoing" && !p.firstOnly ? timing.weeks : rule;
    const all = timing.kind === "ongoing" ? firstFrom(timing.start, p.weekday!, count) : lastBefore(timing.date, p.weekday!, p.firstOnly ? longest : count);
    const coming = all.filter((d) => d >= today);
    const days = timing.kind === "event" && p.firstOnly ? coming.slice(0, count) : coming;
    return { placeId: p.id, days, missed: Math.max(0, count - days.length) };
  });
  for (const p of used) {
    if (!p.insteadOf) continue;
    const taken = new Set(planned.find((x) => x.placeId === p.id)!.days);
    const other = planned.find((x) => x.placeId === p.insteadOf);
    if (other) other.days = other.days.filter((d) => !taken.has(d));
  }
  return planned.filter((p) => p.days.length > 0 || p.missed > 0);
}

/** Weeks for a place the level does not use, when a person adds it. */
const ADDED_WEEKS = 2;

/** Story 22.6: only these places, each with a number of weeks even where the level gives none. */
export const chosenPlaces = (places: PlaceRule[], level: Level, ids: readonly string[]): PlaceRule[] =>
  places.filter((p) => ids.includes(p.id)).map((p) => ((p.weeks[level] ?? 0) > 0 ? p : { ...p, weeks: { ...p.weeks, [level]: ADDED_WEEKS } }));

/** What no longer fits, one line a place. */
export function missedNotes(places: PlaceRule[], planned: PlannedPlace[]): string[] {
  return planned.flatMap((p) => {
    if (p.missed === 0) return [];
    const place = places.find((x) => x.id === p.placeId)!;
    const day = WEEKDAY_NAMES[place.weekday!];
    return p.days.length === 0
      ? [`${place.name}: there is no ${day} left for it.`]
      : [`${place.name}: ${p.days.length} of ${p.days.length + p.missed} ${day}s fit (${listDays(p.days)}); the rest had passed.`];
  });
}

export type KeptDay = { day: string; byHand: boolean };

export type Merge = {
  places: { placeId: string; days: KeptDay[] }[];
  /** Places where a day set by hand was kept. */
  kept: { placeId: string; days: string[] }[];
};

/**
 * New days for an item that already has some: days a person set by hand stay, and count towards the place's number, so
 * the earliest new ones make room for them. A place left with no day is not listed.
 */
export function mergeDates(existing: { placeId: string; days: KeptDay[] }[], planned: PlannedPlace[]): Merge {
  const ids = [...new Set([...planned.map((p) => p.placeId), ...existing.map((p) => p.placeId)])];
  const merged: Merge = { places: [], kept: [] };
  for (const placeId of ids) {
    const hand = (existing.find((p) => p.placeId === placeId)?.days ?? []).filter((d) => d.byHand);
    const wanted = planned.find((p) => p.placeId === placeId)?.days ?? [];
    const fresh = wanted.filter((day) => !hand.some((h) => h.day === day));
    const room = Math.max(0, wanted.length - hand.length);
    const auto = fresh.slice(fresh.length - Math.min(room, fresh.length)).map((day) => ({ day, byHand: false }));
    const days = [...hand, ...auto].sort((a, b) => a.day.localeCompare(b.day));
    if (days.length > 0) merged.places.push({ placeId, days });
    if (hand.length > 0) merged.kept.push({ placeId, days: hand.map((d) => d.day).sort() });
  }
  return merged;
}
