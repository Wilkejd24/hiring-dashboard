"use client";

// One year's totals, side by side, and what the move makes of that year's records.

import type { CheckYear, YearTotals } from "@/data/access/receipts-move";
import { formatMiles } from "@/data/receipts/mileage";
import { formatCents } from "@/data/receipts/money";
import { count } from "./move-wording";

const ROWS: [string, (t: YearTotals) => string][] = [
  ["Receipts", (t) => t.receipts.toLocaleString("en-US")],
  ["Total", (t) => formatCents(t.cents)],
  ["Trips", (t) => t.trips.toLocaleString("en-US")],
  ["Miles", (t) => formatMiles(t.miles)],
  ["Files", (t) => t.files.toLocaleString("en-US")],
];

/** One year: a row for each thing counted, a column for each side. A difference is marked in words and weight. */
export function Totals({ caption, columns }: { caption: string; columns: [string, YearTotals][] }) {
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <caption className="pb-1 text-left font-semibold">{caption}</caption>
      <thead>
        <tr className="border-b border-divider text-text-muted">
          <th scope="col" className="py-1 text-left font-semibold">
            <span className="sr-only">What</span>
          </th>
          {columns.map(([name]) => (
            <th key={name} scope="col" className="py-1 text-right font-semibold">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([label, show]) => {
          const differs = columns.length > 1 && show(columns[0]![1]) !== show(columns[1]![1]);
          return (
            <tr key={label} className="border-b border-divider">
              <th scope="row" className="py-1 text-left font-normal">
                {label}
                {differs ? <span className="font-semibold"> (not the same)</span> : null}
              </th>
              {columns.map(([name, totals]) => (
                <td key={name} className={`py-1 text-right ${differs ? "font-semibold" : ""}`}>
                  {show(totals)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Story 21.10: while Finance is not in use, what was finished counts as handed in. */
export function Becomes({ year, financeInUse }: { year: CheckYear; financeInUse: boolean }) {
  const receipts = [
    year.toHandIn && `${year.toHandIn} to hand in`,
    year.drafts && count(year.drafts, "draft"),
    financeInUse && year.handedIn && `${year.handedIn} handed in`,
    financeInUse && year.paidBack && `${year.paidBack} paid back`,
    financeInUse && year.done && `${year.done} done`,
    !financeInUse && year.handedIn + year.paidBack + year.done && `${year.handedIn + year.paidBack + year.done} handed in`,
  ].filter(Boolean);
  const trips = [year.tripsHandedIn && `${year.tripsHandedIn} handed in`, year.tripsToHandIn && `${year.tripsToHandIn} to hand in`].filter(Boolean);
  if (!receipts.length && !trips.length) return null;
  return (
    <p className="pt-1 text-sm text-text-muted">
      {receipts.length ? `Receipts added: ${receipts.join(", ")}. ` : ""}
      {trips.length ? `Trips added: ${trips.join(", ")}.` : ""}
    </p>
  );
}
