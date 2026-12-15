import { CHURCH_TIME_ZONE } from "@/src/comms/model";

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

/** A church calendar date (`YYYY-MM-DD`) as "Dec 2", with the year when it isn't the current year. */
export function formatChurchDate(isoDate: string, now: Date = new Date()): string {
  // Noon UTC falls on the same calendar date in the church's time zone.
  return formatDay(new Date(`${isoDate}T12:00:00Z`), now);
}

/** "1 day", "15 days". */
export function dayCount(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

const utcDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** "Feb 1, 2027": a purge date, a UTC calendar day (story 6.6), always with the year. */
export function formatUtcDay(value: Date): string {
  return utcDay.format(value);
}
