/**
 * Handing in (story 21.4): the shapes and the one sum that the screens, the server, the PDF and the spreadsheet share.
 * No database: client code may use it.
 */

import { summarizeTrips } from "./mileage";
import type { PaidBy } from "./model";

/** Why something cannot be handed in yet. */
export type Problem = "check" | "account" | "rate";

export const problemWords: Record<Problem, string> = { check: "Needs checking", account: "No account", rate: "No rate for its date" };

export type HandInReceipt = {
  id: string;
  vendor: string;
  date: string | null;
  /** Null only while it still needs checking. */
  cents: number | null;
  paidBy: PaidBy;
  /** Each account's share of the total. */
  accounts: { number: string; name: string; amountCents: number | null }[];
  purpose: string;
  problem: "check" | "account" | null;
  /** The note finance sent it back with. */
  note: string | null;
};

export type HandInTrip = {
  id: string;
  date: string;
  from: string;
  to: string;
  purpose: string;
  /** One way times two for a round trip, in hundredths. */
  totalMiles: number;
  roundTrip: boolean;
  rate: number | null;
  problem: "rate" | null;
  note: string | null;
};

export type HandInTotals = {
  count: number;
  receipts: number;
  trips: number;
  /** Receipts paid with the person's own money. */
  ownCents: number;
  cardCents: number;
  /** Rounded once, over all the trips together. */
  mileageCents: number;
  milesX100: number;
  totalCents: number;
};

export function handInTotals(receipts: { cents: number | null; paidBy: PaidBy }[], trips: { totalMiles: number; rate: number | null }[]): HandInTotals {
  let own = 0;
  let card = 0;
  for (const r of receipts) {
    if (r.paidBy === "own") own += r.cents ?? 0;
    else card += r.cents ?? 0;
  }
  const mileage = summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })));
  return { count: receipts.length + trips.length, receipts: receipts.length, trips: trips.length, ownCents: own, cardCents: card, mileageCents: mileage.cents, milesX100: mileage.totalMilesX100, totalCents: own + card + mileage.cents };
}

export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "3 receipts and 2 trips". */
export const countWords = (t: { receipts: number; trips: number }) => [t.receipts ? many(t.receipts, "receipt") : "", t.trips ? many(t.trips, "trip") : ""].filter(Boolean).join(" and ");

/** What still needs something, in one line: "1 needs checking · 1 needs an account". */
export function needsWords(needs: { check: number; account: number; rate: number }): string {
  return [
    needs.check ? `${needs.check} ${needs.check === 1 ? "needs" : "need"} checking` : "",
    needs.account ? `${needs.account} ${needs.account === 1 ? "needs" : "need"} an account` : "",
    needs.rate ? `${many(needs.rate, "trip")} ${needs.rate === 1 ? "has" : "have"} no rate` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export const NOTE_MAX = 500;
