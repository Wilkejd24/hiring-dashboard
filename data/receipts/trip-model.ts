/** Trip values the mileage pages and the access layer share (story 21.3). No database: client code may use it. */

import type { TripState } from "./model";

/**
 * One end of a trip. A place typed by hand has no point, and neither does Home, which stays private. `here` marks a
 * spot from "Here" that no service could name: its label is what the person types, and it is never stored.
 */
export type TripEnd = { label: string; lat: number | null; lon: number | null; here?: true };

export type TripInput = {
  date: string;
  /** One way, as typed. */
  miles: string;
  roundTrip: boolean;
  purpose: string;
  from: TripEnd | null;
  to: TripEnd | null;
};

export const PURPOSE_MAX = 500;
export const USUAL_NAME_MAX = 60;

export const tripStateWords: Record<TripState, string> = { to_hand_in: "To hand in", handed_in: "Handed in", paid_back: "Paid back" };

/** "10 Oak Avenue, Springfield, IL" shows as "10 Oak Avenue". */
export const shortPlace = (label: string) => label.split(",")[0].trim();

export const routeLine = (from: TripEnd | null, to: TripEnd | null) => [from, to].map((e) => (e ? shortPlace(e.label) : "")).filter(Boolean).join(" → ");

const NOT_RECENT = new Set(["home", "church"]);

/** Places from past trips, newest first, one per name. `trips` comes newest first. */
export function recentPlaces(trips: { from: TripEnd | null; to: TripEnd | null }[], limit = 5): TripEnd[] {
  const out: TripEnd[] = [];
  for (const t of trips) {
    for (const end of [t.to, t.from]) {
      if (!end || NOT_RECENT.has(end.label.toLowerCase())) continue;
      const before = out.find((p) => p.label.toLowerCase() === end.label.toLowerCase());
      if (before) {
        // An older trip may hold a point that a newer, typed one lacks.
        if (before.lat === null && end.lat !== null) Object.assign(before, { lat: end.lat, lon: end.lon });
        continue;
      }
      if (out.length < limit) out.push({ ...end });
    }
  }
  return out;
}
