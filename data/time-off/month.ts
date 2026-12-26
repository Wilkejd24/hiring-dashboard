import { addDays, isDay, shortDay, weekStart } from "@/data/communications/days";
import type { Days } from "./model";

/** Days of a month and of a year, for everyone's time off (story 24.3). */

export const isMonth = (value: unknown): value is string => typeof value === "string" && /^20\d\d-\d\d$/.test(value) && isDay(`${value}-01`);

export const addMonths = (month: string, n: number): string => {
  const at = new Date(`${month}-01T00:00:00Z`);
  at.setUTCMonth(at.getUTCMonth() + n);
  return at.toISOString().slice(0, 7);
};

/** The Mondays of the weeks that show a month: from the week of its first day to the week of its last. */
export function monthWeeks(month: string): string[] {
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks: string[] = [];
  for (let week = weekStart(`${month}-01`); week <= last; week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
export const monthTitle = (month: string, today: string) => `${monthName.format(new Date(`${month}-01T00:00:00Z`))}${month.slice(0, 4) === today.slice(0, 4) ? "" : ` ${month.slice(0, 4)}`}`;

/** "Feb 12", "Apr 5 to 6", "May 21 afternoon", as a person's year lists them. */
export function shortWords({ first, last, part }: Days): string {
  if (first === last) return `${shortDay(first)}${part === "all" ? "" : ` ${part}`}`;
  return `${shortDay(first)} to ${first.slice(0, 7) === last.slice(0, 7) ? Number(last.slice(8)) : shortDay(last)}`;
}
