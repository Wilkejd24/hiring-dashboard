/** Calendar days as `YYYY-MM-DD`, counted in UTC so daylight saving never moves one. Weeks run Monday to Sunday. */

const DAY_MS = 86_400_000;

export const isDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
};

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The Monday of the week a day is in: the week ends on the Sunday everything is heading for. */
export const weekStart = (day: string): string => addDays(day, -((weekdayOf(day) + 6) % 7));

/** The day of `weekday` inside the week that starts on `monday`. */
export const dayInWeek = (monday: string, weekday: number): string => addDays(monday, (weekday + 6) % 7);

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
  return (day: string) => f.format(new Date(`${day}T00:00:00Z`));
};
export const monthDay = format({ month: "long", day: "numeric" });
export const shortDay = format({ month: "short", day: "numeric" });
export const longDay = format({ weekday: "long", month: "long", day: "numeric" });
export const longDayYear = format({ weekday: "long", month: "long", day: "numeric", year: "numeric" });

/** "Jan 3 – 9", "Dec 28 – Jan 3". */
export function weekLabel(monday: string): string {
  const sunday = addDays(monday, 6);
  return monday.slice(0, 7) === sunday.slice(0, 7) ? `${shortDay(monday)} – ${Number(sunday.slice(8))}` : `${shortDay(monday)} – ${shortDay(sunday)}`;
}

/** "January 4 to 10", "December 28 to January 3". */
export function weekWords(monday: string, day: (day: string) => string = monthDay): string {
  const sunday = addDays(monday, 6);
  return `${day(monday)} to ${monday.slice(0, 7) === sunday.slice(0, 7) ? Number(sunday.slice(8)) : day(sunday)}`;
}

/** "December 6, 13 and 20"; months are named where they change. */
export function listDays(days: string[]): string {
  const parts = [...days].sort().map((d, i, all) => (i > 0 && all[i - 1].slice(0, 7) === d.slice(0, 7) ? String(Number(d.slice(8))) : monthDay(d)));
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
