/** Receipts and trips added up by year, to compare the backup with the portal. */

import { isDate } from "../mileage";
import { isEmptyDraft, type OldReceipt, type OldTrip } from "./wire";

export type YearTotals = { year: string; receipts: number; cents: number; trips: number; miles: number; files: number };

export const NO_DATE = "No date";

/** Newest year first, "No date" last. */
export function yearTotals(receipts: { date: string | null; cents: number | null; files: number }[], trips: { date: string; miles: number; roundTrip: boolean }[]): YearTotals[] {
  const years = new Map<string, YearTotals>();
  const at = (date: string | null) => {
    const year = date && isDate(date) ? date.slice(0, 4) : NO_DATE;
    let found = years.get(year);
    if (!found) years.set(year, (found = { year, receipts: 0, cents: 0, trips: 0, miles: 0, files: 0 }));
    return found;
  };
  for (const r of receipts) {
    const y = at(r.date);
    y.receipts++;
    y.cents += r.cents ?? 0;
    y.files += r.files;
  }
  for (const t of trips) {
    const y = at(t.date);
    y.trips++;
    y.miles += t.miles * (t.roundTrip ? 2 : 1);
  }
  return [...years.values()].sort((a, b) => Number(a.year === NO_DATE) - Number(b.year === NO_DATE) || b.year.localeCompare(a.year));
}

/** The backup's own rows added up, before any of them is mapped: the figures the move is compared with. */
export function oldTotals(person: { receipts: OldReceipt[]; trips: OldTrip[] }): YearTotals[] {
  return yearTotals(
    person.receipts.filter((r) => !isEmptyDraft(r)).map((r) => ({ date: r.date, cents: r.totalCents, files: r.files.length })),
    person.trips,
  );
}
