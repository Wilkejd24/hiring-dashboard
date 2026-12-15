/**
 * Church calendar dates (spine: Dates). Days are counted in the church's time
 * zone. Kept in Core so both Hiring and Comms can use it without depending on
 * each other.
 */
export const CHURCH_TIME_ZONE = "America/Chicago";

const churchDay = new Intl.DateTimeFormat("en-CA", { timeZone: CHURCH_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar date of an instant in the church's time zone, as `YYYY-MM-DD`. */
export function churchDate(value: Date): string {
  return churchDay.format(value);
}
