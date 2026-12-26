/** How Today says a time, a day and a first name. */

import { churchDate, CHURCH_TIME_ZONE } from "@/data/core/church-date";
import { formatChurchClock, formatChurchWhen } from "@/data/hiring/slots";

export const DAY_MS = 86_400_000;

const dateWords = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, month: "short", day: "numeric" });
const weekdayWord = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long" });

/** "today at 2:00 PM", "Thursday at 2:00 PM", or with the date when a week or more off. */
export function whenWords(at: Date, now: Date): string {
  const day = churchDate(at);
  if (day === churchDate(now)) return `today at ${formatChurchClock(at)}`;
  if (day === churchDate(new Date(now.getTime() + DAY_MS))) return `tomorrow at ${formatChurchClock(at)}`;
  const ahead = at.getTime() - now.getTime();
  if (ahead > 0 && ahead < 6 * DAY_MS) return `${weekdayWord.format(at)} at ${formatChurchClock(at)}`;
  return formatChurchWhen(at);
}

export function ago(at: Date, now: Date): string {
  const days = Math.round((Date.parse(churchDate(now)) - Date.parse(churchDate(at))) / DAY_MS);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/** A calendar date (`YYYY-MM-DD`) as "Dec 19"; noon UTC is that day in church time. */
export const formatDay = (date: string) => dateWords.format(new Date(`${date}T12:00:00Z`));
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
