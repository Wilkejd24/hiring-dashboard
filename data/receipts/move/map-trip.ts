/** What a trip, or a usual trip, of the old app becomes. */

import { churchDate } from "../../core/church-date";
import { type TripState } from "../model";
import { TRIPS_HANDED_IN_THROUGH, type OldSettings, type OldTrip, type OldTripEnds } from "./wire";
import { day, INT_MAX, time } from "./map-values";

export type MovedTrip = {
  oldId: string;
  date: string;
  miles: number;
  roundTrip: boolean;
  purpose: string;
  fromLabel: string | null;
  fromLat: number | null;
  fromLon: number | null;
  toLabel: string | null;
  toLat: number | null;
  toLon: number | null;
  state: TripState;
  createdAt: Date;
  updatedAt: Date;
};

/** A street address kept as "home" is private: it is stored as the word, with no point. A town is an ordinary name. */
function ends(t: OldTripEnds, settings: OldSettings | null) {
  const home = settings?.homePrecision === "address" ? settings.homeLabel?.trim().toLowerCase() : undefined;
  const end = (label: string | null, lat: number | null, lon: number | null) => {
    const l = label?.trim() || null;
    if (l && (l.toLowerCase() === "home" || l.toLowerCase() === home)) return { label: "Home", lat: null, lon: null };
    const point = l !== null && lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    return { label: l, lat: point ? lat : null, lon: point ? lon : null };
  };
  const from = end(t.fromLabel, t.fromLat, t.fromLon);
  const to = end(t.toLabel, t.toLat, t.toLon);
  return { fromLabel: from.label, fromLat: from.lat, fromLon: from.lon, toLabel: to.label, toLat: to.lat, toLon: to.lon };
}

const goodMiles = (miles: number) => Number.isInteger(miles) && miles > 0 && miles <= INT_MAX / 2;

export function mapTrip(t: OldTrip, settings: OldSettings | null, now: Date = new Date()): { row: MovedTrip | null; problems: string[] } {
  const name = `Trip on ${t.date}`;
  const date = day(t.date);
  if (!date) return { row: null, problems: [`${name}: the date is not a real date, so it does not move.`] };
  if (!goodMiles(t.miles)) return { row: null, problems: [`${name}: the miles are not a number above zero, so it does not move.`] };
  const added = time(t.createdAt);
  // With no record of when it was added, its own date stands in.
  const addedDay = added ? churchDate(added) : date;
  const createdAt = added ?? now;
  return {
    row: {
      oldId: t.id,
      date,
      miles: t.miles,
      roundTrip: t.roundTrip,
      purpose: t.purpose,
      ...ends(t, settings),
      state: addedDay <= TRIPS_HANDED_IN_THROUGH ? "handed_in" : "to_hand_in",
      createdAt,
      updatedAt: createdAt,
    },
    problems: [],
  };
}

export function mapUsualTrip(t: OldTripEnds & { id: string; label: string; miles: number; roundTrip: boolean; purpose: string }, settings: OldSettings | null) {
  if (!t.label.trim() || !goodMiles(t.miles)) return { row: null, problems: [`Usual trip "${t.label}": it has no name or no miles, so it does not move.`] };
  return { row: { oldId: t.id, label: t.label.trim(), miles: t.miles, roundTrip: t.roundTrip, purpose: t.purpose, ...ends(t, settings) }, problems: [] };
}
