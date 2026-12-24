/**
 * The periods of the Mileage list and how a range reads, ported from the old app (`date-presets.ts`, `mileage-view.ts`).
 * Dates are church days (YYYY-MM-DD). Nothing here reads a clock: the caller passes today.
 */

export const tripPeriods = ["this_month", "last_month", "this_year", "last_year", "all", "custom"] as const;
export type TripPeriod = (typeof tripPeriods)[number];
export const tripPeriodWords: Record<TripPeriod, string> = {
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  last_year: "Last year",
  all: "All",
  custom: "Custom dates",
};

export type DayRange = { from: string; to: string };

const day = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10);

/** "All" is an open range; "custom" is whatever the person chose. */
export function tripRange(period: TripPeriod, today: string, custom: DayRange): DayRange {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  if (period === "all") return { from: "", to: "" };
  if (period === "custom") return custom;
  if (period === "last_year") return { from: day(y - 1, 0, 1), to: day(y - 1, 11, 31) };
  if (period === "this_year") return { from: day(y, 0, 1), to: day(y, 11, 31) };
  const month = period === "this_month" ? m : m - 1;
  return { from: day(y, month, 1), to: day(y, month + 1, 0) };
}

/** The period to report on: the one shown if it holds all these days, else the month that does, else first to last. */
export function periodHolding(dates: string[], today: string, shown: { period: TripPeriod; custom: DayRange }): { period: TripPeriod; custom: DayRange } {
  const holds = (range: DayRange) => dates.every((d) => inRange(d, range));
  if (holds(tripRange(shown.period, today, shown.custom))) return shown;
  const month = (["this_month", "last_month"] as const).find((p) => holds(tripRange(p, today, shown.custom)));
  if (month) return { ...shown, period: month };
  const sorted = [...dates].sort();
  return { period: "custom", custom: { from: sorted[0]!, to: sorted.at(-1)! } };
}

export const inRange = (date: string, { from, to }: DayRange) => (!from || date >= from) && (!to || date <= to);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parts = (date: string) => ({ y: Number(date.slice(0, 4)), m: MONTHS[Number(date.slice(5, 7)) - 1]!, d: Number(date.slice(8, 10)) });

/** "Dec 1 – 24". It never runs past today, and an open end takes the first or last of the dates shown. */
export function rangeWords({ from, to }: DayRange, today: string, dates: string[] = []): string {
  let a = from;
  let b = to;
  if (!a || !b) {
    if (!dates.length) return "";
    const sorted = [...dates].sort();
    a = a || sorted[0]!;
    b = b || sorted[sorted.length - 1]!;
  }
  if (b > today && today >= a) b = today;
  const x = parts(a);
  const z = parts(b);
  const thisYear = Number(today.slice(0, 4));
  if (a === b) return `${x.m} ${x.d}${x.y === thisYear ? "" : `, ${x.y}`}`;
  if (x.y !== z.y) return `${x.m} ${x.d}, ${x.y} – ${z.m} ${z.d}${z.y === thisYear ? "" : `, ${z.y}`}`;
  const year = x.y === thisYear ? "" : `, ${x.y}`;
  return x.m === z.m ? `${x.m} ${x.d} – ${z.d}${year}` : `${x.m} ${x.d} – ${z.m} ${z.d}${year}`;
}

const fullDay = (date: string) => {
  const { y, m, d } = parts(date);
  return `${m} ${d}, ${y}`;
};

/** How a report names its period, as the old app's: "Dec 1, 2026 to Dec 31, 2026", or "All dates". */
export const periodLabel = ({ from, to }: DayRange) => (from || to ? `${from ? fullDay(from) : "the start"} to ${to ? fullDay(to) : "today"}` : "All dates");

/** The first to the last of these days. */
export function datesLabel(dates: string[]): string {
  const sorted = [...dates].sort();
  const [first, last] = [sorted[0], sorted.at(-1)];
  return !first ? "" : first === last ? fullDay(first) : periodLabel({ from: first, to: last! });
}
