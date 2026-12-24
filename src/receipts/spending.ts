/** The periods and address words of the Spending page (story 21.5). No imports, so client code may use it. */

export const spendingPeriods = ["this_month", "last_month", "this_year", "last_year"] as const;
export type SpendingPeriod = (typeof spendingPeriods)[number];

export const periodLabels: Record<SpendingPeriod, string> = {
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  last_year: "Last year",
};

export const toPeriod = (value: unknown): SpendingPeriod => (spendingPeriods.includes(value as SpendingPeriod) ? (value as SpendingPeriod) : "this_year");

/** In place of an account number: receipts with no account, and the mileage line. Account numbers are digits. */
export const NO_ACCOUNT = "none";
export const MILEAGE = "mileage";

const pad = (n: number) => String(n).padStart(2, "0");

/** The church days a period covers (`today` is YYYY-MM-DD), and the year whose chart names its accounts. */
export function periodRange(period: SpendingPeriod, today: string): { from: string; to: string; year: number } {
  const year = Number(today.slice(0, 4));
  if (period === "this_year" || period === "last_year") {
    const y = period === "this_year" ? year : year - 1;
    return { from: `${y}-01-01`, to: `${y}-12-31`, year: y };
  }
  const index = year * 12 + Number(today.slice(5, 7)) - 1 - (period === "last_month" ? 1 : 0);
  const [y, m] = [Math.floor(index / 12), (index % 12) + 1];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}`, year: y };
}

/** How the period is written after "in": "January", or "2026". */
export function periodName(period: SpendingPeriod, today: string): string {
  const { from, year } = periodRange(period, today);
  if (period === "this_year" || period === "last_year") return String(year);
  return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${from}T00:00:00Z`));
}
