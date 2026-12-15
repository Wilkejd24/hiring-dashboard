/**
 * AD-29: business days for the decision readout (OKR-2). Pure and
 * client-safe. Monday to Friday in the given time zone; no holiday calendar.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function calendarDate(value: Date, zone: string): string {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(zone, f);
  }
  return f.format(value);
}

/** Days since 1970-01-01 for a `YYYY-MM-DD` calendar date. */
function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** 1970-01-01 was a Thursday: day 0 is Thursday, so (day + 4) % 7 is 0 on Sunday. */
const isWeekday = (day: number) => {
  const dow = (((day + 4) % 7) + 7) % 7;
  return dow !== 0 && dow !== 6;
};

/**
 * True when `to` falls within `n` business days after `from`: counting the
 * Monday-to-Friday calendar dates after `from`'s date up to and including
 * `to`'s date, in `zone`, there are at most `n`. The time of day doesn't
 * matter, so the deadline is the end of the n-th business day. A `to` on or
 * before `from`'s date is within. `to` may be an instant or a calendar date
 * (`YYYY-MM-DD`, already in `zone`).
 *
 * Decided Friday: told by the next Friday is within 5; the Monday after that is not.
 */
export function withinBusinessDays(from: Date, to: Date | string, n: number, zone: string): boolean {
  const start = dayNumber(calendarDate(from, zone));
  const end = dayNumber(typeof to === "string" ? to : calendarDate(to, zone));
  let count = 0;
  for (let day = start + 1; day <= end; day++) {
    if (isWeekday(day)) count++;
    if (count > n) return false;
  }
  return true;
}
