/** A stored receipt or trip as the hand-in screens show it, with what stops it being handed in. */

import { asc, eq, inArray } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { type HandInReceipt, type HandInTrip } from "./hand-in-model";
import { effectiveMilesX100 } from "./mileage";
import { receipt, receiptAccount, receiptSplit, receiptTrip } from "./schema";

export type ReceiptRow = typeof receipt.$inferSelect;
type TripRow = typeof receiptTrip.$inferSelect;

async function accountsOf(db: Db | Tx, ids: string[]) {
  const rows = ids.length
    ? await db
        .select({ receiptId: receiptSplit.receiptId, accountId: receiptSplit.accountId, amountCents: receiptSplit.amountCents, number: receiptAccount.number, name: receiptAccount.name })
        .from(receiptSplit)
        .leftJoin(receiptAccount, eq(receiptAccount.id, receiptSplit.accountId))
        .where(inArray(receiptSplit.receiptId, ids))
        .orderBy(asc(receiptSplit.position))
    : [];
  return (id: string) => rows.filter((r) => r.receiptId === id);
}

export async function receiptViews(db: Db | Tx, rows: ReceiptRow[], notes: Map<string, string>): Promise<HandInReceipt[]> {
  const accounts = await accountsOf(db, rows.map((r) => r.id));
  return rows.map((r) => {
    const splits = accounts(r.id);
    const problem = r.draft || r.totalCents === null || r.date === null ? "check" : splits.length === 0 || splits.some((s) => !s.number) ? "account" : null;
    return {
      id: r.id,
      vendor: r.vendor,
      date: r.date,
      cents: r.totalCents,
      paidBy: r.paidBy,
      purpose: r.purpose,
      accounts: splits.filter((s) => s.number).map((s) => ({ number: s.number!, name: s.name!, amountCents: s.amountCents })),
      problem,
      note: notes.get(r.id) ?? null,
    };
  });
}

export const tripView = (t: TripRow, rate: number | null, notes: Map<string, string>): HandInTrip => ({
  id: t.id,
  date: t.date,
  from: t.fromLabel ?? "",
  to: t.toLabel ?? "",
  purpose: t.purpose,
  totalMiles: effectiveMilesX100(t),
  roundTrip: t.roundTrip,
  rate,
  problem: rate === null ? "rate" : null,
  note: notes.get(t.id) ?? null,
});
