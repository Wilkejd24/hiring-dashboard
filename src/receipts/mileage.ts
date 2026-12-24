/**
 * Mileage rules, from the old app (src/lib/mileage.ts):
 * - Miles are whole hundredths (12.40 -> 1240). The miles entered are one way; a round trip doubles them.
 * - Rates are dollars a mile in ten-thousandths (0.70 -> 7000, 0.655 -> 6550) and apply by date range. Nothing is
 *   built in: no rate for a date means no amount.
 * - Money is rounded once, on the total, never per trip.
 */

import { DEFAULT_RATE_CHECK_MONTHS } from "./model";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (s: unknown): s is string =>
  typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;

export function parseMilesX100(input: unknown): number | null {
  const s = String(input ?? "").replace(/[,\s]/g, "");
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * 100);
  return v > 0 && v <= 10_000_000 ? v : null;
}

export const formatMiles = (x100: number) => (x100 / 100).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

/** "0.70", "$0.655", ".67" -> ten-thousandths. Up to 4 decimals, more than 0 and less than $10. */
export function parseRateX10000(input: unknown): number | null {
  const s = String(input ?? "").replace(/[$\s]/g, "");
  if (!/^\d*\.?\d{1,4}$|^\d+$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * 10000);
  return v > 0 && v < 100000 ? v : null;
}

/** 7000 -> "0.70", 6550 -> "0.655". */
export function formatRate(x: number): string {
  let s = (x / 10000).toFixed(4);
  while (s.endsWith("0") && /\.\d{3,}$/.test(s)) s = s.slice(0, -1);
  return s;
}

export type Rate = { id: string; startsOn: string; endsOn: string | null; rate: number };

export function rateForDate<R extends Rate>(rates: R[], date: string): R | null {
  return rates.find((r) => r.startsOn <= date && (r.endsOn === null || date <= r.endsOn)) ?? null;
}

export function rangesOverlap(a: { from: string; to: string | null }, b: { from: string; to: string | null }): boolean {
  return a.from <= (b.to ?? "9999-12-31") && b.from <= (a.to ?? "9999-12-31");
}

export const effectiveMilesX100 = (t: { miles: number; roundTrip: boolean }) => t.miles * (t.roundTrip ? 2 : 1);

export type MileageSummary = { trips: number; totalMilesX100: number; unrated: number; cents: number };

/** Sums miles x rate exactly in whole numbers, then rounds to cents once. Trips with no rate are left out and counted. */
export function summarizeTrips(trips: { totalMilesX100: number; rate: number | null }[]): MileageSummary {
  let units = 0;
  let miles = 0;
  let unrated = 0;
  for (const t of trips) {
    miles += t.totalMilesX100;
    if (t.rate === null) unrated++;
    else units += t.totalMilesX100 * t.rate; // hundredths of a mile x ten-thousandths of a dollar = a millionth
  }
  return { trips: trips.length, totalMilesX100: miles, unrated, cents: Math.round(units / 10000) };
}

/** One trip's value in cents, for showing only. A total is rounded once, never summed from these. */
export const tripCents = (t: { totalMilesX100: number; rate: number | null }) => (t.rate === null ? null : (t.totalMilesX100 * t.rate) / 10000);

export const IRS_RATES_URL = "https://www.irs.gov/tax-professionals/standard-mileage-rates";

const dayNumber = (iso: string) => Math.floor(Date.parse(iso + "T00:00:00Z") / 86_400_000);

function addMonths(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/**
 * The IRS sometimes changes the rate mid-year, and the app cannot look it up. So it asks for the rate to be checked
 * on the chosen schedule (1, 3 or 6 months), and again every December and January.
 */
export function rateReminder(checkedOn: string | null, hasRates: boolean, today: string, months: number = DEFAULT_RATE_CHECK_MONTHS): { due: boolean; daysSince: number | null; newYear: boolean } {
  if (!hasRates) return { due: false, daysSince: null, newYear: false }; // "no rate set" says this already
  const month = Number(today.slice(5, 7));
  const year = Number(today.slice(0, 4));
  // The IRS announces next year's rate in December: from 1 December to 31 January, ask until checked since 1 December.
  const windowStart = month === 12 ? `${year}-12-01` : month === 1 ? `${year - 1}-12-01` : null;
  const valid = !!checkedOn && isDate(checkedOn);
  const daysSince = valid ? dayNumber(today) - dayNumber(checkedOn) : null;
  const newYear = windowStart !== null && (!valid || checkedOn < windowStart);
  return { due: newYear || !valid || today >= addMonths(checkedOn, months), daysSince, newYear };
}
