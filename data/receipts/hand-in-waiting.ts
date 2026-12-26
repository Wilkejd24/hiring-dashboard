/** What a person still has to hand in, what was sent back to them and what they are owed. */

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { handInTotals, type HandInReceipt, type HandInTrip } from "./hand-in-model";
import { effectiveMilesX100, rateForDate } from "./mileage";
import { listRates } from "./rates";
import { receipt, receiptHandInItem, receiptTrip } from "./schema";
import { receiptViews, tripView, type ReceiptRow } from "./hand-in-views";
import { notesFor } from "./hand-in-notes";

const notHandedIn = (table: typeof receipt | typeof receiptTrip, ownerId: string) => and(eq(table.ownerId, ownerId), eq(table.state, "to_hand_in"));

/** How many of the owner's receipts, or trips, were sent back and are not handed in again: those `toHandIn` gives a note. */
export async function countSentBack(db: Db | Tx, ownerId: string, kind: "receipt" | "trip"): Promise<number> {
  const table = kind === "receipt" ? receipt : receiptTrip;
  const notes = await notesFor(db, ownerId);
  if (notes.size === 0) return 0;
  const rows = await db.select({ id: table.id }).from(table).where(notHandedIn(table, ownerId));
  return rows.filter((r) => notes.has(r.id)).length;
}

/**
 * Everything the owner has not handed in, ready or not. `every` also gives all their receipts, in any state, from the
 * same read (story 21.12: Home's latest ones).
 */
export async function toHandIn(db: Db | Tx, ownerId: string, every = false): Promise<{ receipts: HandInReceipt[]; trips: HandInTrip[]; all: ReceiptRow[] }> {
  const all = await db
    .select()
    .from(receipt)
    .where(every ? eq(receipt.ownerId, ownerId) : notHandedIn(receipt, ownerId))
    .orderBy(desc(receipt.date), desc(receipt.createdAt));
  const rows = every ? all.filter((r) => r.state === "to_hand_in") : all;
  const trips = await db
    .select()
    .from(receiptTrip)
    .where(notHandedIn(receiptTrip, ownerId))
    .orderBy(desc(receiptTrip.date), desc(receiptTrip.createdAt));
  const notes = await notesFor(db, ownerId);
  const rates = await listRates(db);
  return { receipts: await receiptViews(db, rows, notes), trips: trips.map((t) => tripView(t, rateForDate(rates, t.date)?.rate ?? null, notes)), all };
}

/** Story 21.12: these of the owner's saved receipts, in any state, with where each stands. */
export async function listedReceipts(db: Db | Tx, ownerId: string, ids: string[]) {
  const rows = ids.length
    ? await db
        .select()
        .from(receipt)
        .where(and(eq(receipt.ownerId, ownerId), inArray(receipt.id, ids), eq(receipt.draft, false)))
        .orderBy(desc(receipt.date), desc(receipt.createdAt))
    : [];
  const views = await receiptViews(db, rows, new Map());
  return rows.map((row, i) => ({ state: row.state, handedInAt: row.handedInAt, view: views[i]! }));
}

/** Money of the person's own that is handed in and not yet paid back, at the rates it was handed in at. */
export async function owedCents(db: Db | Tx, ownerId: string): Promise<number> {
  const receipts = await db
    .select({ cents: receipt.totalCents, paidBy: receipt.paidBy })
    .from(receipt)
    .where(and(eq(receipt.ownerId, ownerId), eq(receipt.state, "handed_in"), eq(receipt.paidBy, "own")));
  // Rounded once for each hand-in, as finance pays them.
  const trips = await db
    .select({ handInId: receiptHandInItem.handInId, miles: receiptTrip.miles, roundTrip: receiptTrip.roundTrip, rate: receiptHandInItem.rate })
    .from(receiptTrip)
    .innerJoin(receiptHandInItem, and(eq(receiptHandInItem.tripId, receiptTrip.id), isNull(receiptHandInItem.releasedAt)))
    .where(and(eq(receiptTrip.ownerId, ownerId), eq(receiptTrip.state, "handed_in")));
  const byHandIn = Map.groupBy(trips, (t) => t.handInId);
  return [...byHandIn.values()].reduce(
    (sum, group) => sum + handInTotals([], group.map((t) => ({ totalMiles: effectiveMilesX100(t), rate: t.rate }))).mileageCents,
    handInTotals(receipts, []).totalCents,
  );
}
