import { churchDate } from "@/data/core/church-date";

/**
 * Epic 8 (AD-E8-2): start dates are church-time calendar dates, `YYYY-MM-DD` strings, never `Date`s. Pure, so the
 * profile's client components and the server rules share one set of date helpers.
 */

/** E08-REQ-02: a start date may be this many days before today… */
export const START_DATE_DAYS_BEFORE = 30;
/** …and this many days after. */
export const START_DATE_DAYS_AFTER = 365;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` plus `days`, by calendar (UTC arithmetic on the date alone, so a DST change never moves it). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** E08-REQ-02: the earliest and latest accepted start date for `now`, in church time. */
export function startDateRange(now: Date = new Date()): { min: string; max: string } {
  const today = churchDate(now);
  return { min: addDays(today, -START_DATE_DAYS_BEFORE), max: addDays(today, START_DATE_DAYS_AFTER) };
}

const LONG_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });

/** `2027-02-02` as "Tuesday, February 2, 2027" (for the Welcome email). */
export function formatLongDay(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(t) ? day : LONG_DAY.format(new Date(t));
}
