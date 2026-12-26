import { churchDate } from "../core/church-date";

/**
 * Which year's chart of accounts applies to a given date.
 * - exact year if that chart exists
 * - otherwise the closest earlier year (a 2027 receipt before the 2027 chart is imported uses 2026)
 * - otherwise the earliest later year
 * - null if there are no charts at all
 */
export function pickChartYear(years: number[], dateYear: number): number | null {
  const sorted = [...new Set(years)].filter((y) => y > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  if (sorted.includes(dateYear)) return dateYear;
  const earlier = sorted.filter((y) => y < dateYear);
  return earlier.length ? earlier[earlier.length - 1] : sorted[0];
}

/** Year of a YYYY-MM-DD string, or the current year when the date is empty/invalid. */
export function yearOfDate(date: string | null | undefined, today = new Date()): number {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(date ?? "");
  return m ? Number(m[1]) : Number(churchDate(today).slice(0, 4));
}
