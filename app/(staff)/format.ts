/** Dates are stored in UTC and shown in the church's time zone (spine: Dates). */
export const CHURCH_TIME_ZONE = "America/Chicago";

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
