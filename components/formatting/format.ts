import { CHURCH_TIME_ZONE } from "@/data/comms/model";

/** Dates are stored in UTC and shown in the church's time zone (spine: Dates). */
export { CHURCH_TIME_ZONE };

const dateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: CHURCH_TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "medium",
});

export function formatDateTime(value: Date): string {
  return dateTime.format(value);
}

const yearOf = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, year: "numeric" });
const monthDay = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "short", day: "numeric" });
const monthDayYear = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "short", day: "numeric", year: "numeric" });
const monthYear = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "long", year: "numeric" });

/** "Dec 2", with the year when it isn't the current year (EXPERIENCE.md: Voice and microcopy). */
export function formatDay(value: Date, now: Date = new Date()): string {
  return yearOf.format(value) === yearOf.format(now) ? monthDay.format(value) : monthDayYear.format(value);
}

/** "May 2026". */
export function formatMonthYear(value: Date): string {
  return monthYear.format(value);
}

const time = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** "4:12 PM". */
export function formatTime(value: Date): string {
  return time.format(value);
}

/** "Dec 9, 4:12 PM", with the year when it isn't the current year (EXPERIENCE.md: Voice and microcopy). */
export function formatDayTime(value: Date, now: Date = new Date()): string {
  return `${formatDay(value, now)}, ${formatTime(value)}`;
}

/** "today, 9:42 AM" on the same day in church time, else as `formatDayTime`. */
export function formatSince(value: Date, now: Date = new Date()): string {
  return formatDay(value, now) === formatDay(now, now) ? `today, ${formatTime(value)}` : formatDayTime(value, now);
}

/** Story 9.2: "just now", "5 minutes ago", "1 hour ago", "3 days ago", "2 months ago" (never negative). */
export function timeAgo(value: Date, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - value.getTime()) / 1000));
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return plural(Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return plural(Math.floor(seconds / 3600), "hour");
  const days = Math.floor(seconds / 86_400);
  return days < 60 ? plural(days, "day") : plural(Math.floor(days / 30), "month");
}

/** A church calendar date (`YYYY-MM-DD`) as "Dec 2", with the year when it isn't the current year. */
export function formatChurchDate(isoDate: string, now: Date = new Date()): string {
  // Noon UTC falls on the same calendar date in the church's time zone.
  return formatDay(new Date(`${isoDate}T12:00:00Z`), now);
}

/** "1 day", "15 days". */
export function dayCount(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/**
 * The daily purge runs from the cron "17 8 * * *" in wrangler.jsonc: 08:17 UTC,
 * which is 02:17 or 03:17 Central, so the run's UTC date and its Central date
 * are the same day. Keep these in step with that cron (a test reads both).
 */
export const PURGE_CRON_UTC = { hour: 8, minute: 17 } as const;

/**
 * The first purge run at or after `purgeOn`, the moment a record becomes due
 * (E07-REQ-105). A record due at 05:00 UTC on Feb 2 is picked up by that day's
 * 08:17 UTC run; one due at 10:00 UTC on Feb 2 waits for Feb 3's run.
 */
export function purgeRunAt(purgeOn: Date): Date {
  const run = new Date(Date.UTC(purgeOn.getUTCFullYear(), purgeOn.getUTCMonth(), purgeOn.getUTCDate(), PURGE_CRON_UTC.hour, PURGE_CRON_UTC.minute));
  if (run.getTime() < purgeOn.getTime()) run.setUTCDate(run.getUTCDate() + 1);
  return run;
}

const purgeDay = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "short", day: "numeric", year: "numeric" });

/**
 * "Feb 1, 2027": the church-calendar (Central) date on which the daily purge
 * will run for a record due at `purgeOn`, always with the year (E07-REQ-105).
 */
export function formatPurgeDay(purgeOn: Date): string {
  return purgeDay.format(purgeRunAt(purgeOn));
}

/** Kept for existing callers: a purge date is now always shown as the day the purge runs. */
export const formatUtcDay = formatPurgeDay;
