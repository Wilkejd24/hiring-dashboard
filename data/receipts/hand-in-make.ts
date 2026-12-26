/** Making a hand-in of exactly what was ticked, or nothing. */

import { and, asc, eq, inArray } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "../platform/db";
import { handInTotals } from "./hand-in-model";
import { rateForDate } from "./mileage";
import { listRates } from "./rates";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "./schema";
import { receiptViews, tripView } from "./hand-in-views";
import { contentOf, heldItems } from "./hand-in-read";

export type HandInRequest = { receiptIds: string[]; tripIds: string[]; totalCents: number };
export type HandInResult = { handInId: string; count: number; totalCents: number } | { refused: "gone" | "handed" | "not_ready" | "changed" };

export type HandInOptions = {
  /** Story 19.9: who handed it in for the owner. */
  handedInBy?: string | null;
  /** Story 21.11: while Finance is not in use, a receipt with no account can be handed in. */
  noAccount?: boolean;
  /** Story 21.11: it was emailed. The press made this id, so that the same press finds the hand-in again. */
  emailed?: { id: string };
};

/**
 * Hands in exactly what was ticked, or nothing. The rows are locked in id order, so a second press, or a second
 * phone, waits and then finds them held: by one hand-in of just these, which is the answer it gets too.
 * `totalCents` is what the person saw; a receipt or rate changed since then hands in nothing.
 */
export async function handInTx(tx: Tx, ownerId: string, input: HandInRequest, now: Date = new Date(), options: HandInOptions = {}): Promise<HandInResult> {
  const receiptIds = [...new Set(input.receiptIds)].sort();
  const tripIds = [...new Set(input.tripIds)].sort();
  const receipts = receiptIds.length
    ? await tx.select().from(receipt).where(and(eq(receipt.ownerId, ownerId), inArray(receipt.id, receiptIds))).orderBy(asc(receipt.id)).for("update")
    : [];
  const trips = tripIds.length
    ? await tx.select().from(receiptTrip).where(and(eq(receiptTrip.ownerId, ownerId), inArray(receiptTrip.id, tripIds))).orderBy(asc(receiptTrip.id)).for("update")
    : [];
  const count = receipts.length + trips.length;
  if (count === 0 || receipts.length !== receiptIds.length || trips.length !== tripIds.length) return { refused: "gone" };

  if ([...receipts, ...trips].some((r) => r.state !== "to_hand_in")) {
    const again = await sameHandIn(tx, ownerId, receiptIds, tripIds);
    return again ?? { refused: "handed" };
  }

  const rates = await listRates(tx);
  const receiptRows = await receiptViews(tx, receipts, new Map());
  const tripRows = trips.map((t) => tripView(t, rateForDate(rates, t.date)?.rate ?? null, new Map()));
  if (receiptRows.some((r) => r.problem && !(options.noAccount && r.problem === "account")) || tripRows.some((t) => t.problem)) return { refused: "not_ready" };
  const totals = handInTotals(receiptRows, tripRows);
  if (totals.totalCents !== input.totalCents) return { refused: "changed" };

  const handInId = options.emailed?.id ?? uuidv7();
  await tx.insert(receiptHandIn).values({ id: handInId, ownerId, handedInAt: now, handedInBy: options.handedInBy ?? null, emailedAt: options.emailed ? now : null });
  await tx.insert(receiptHandInItem).values([
    ...receiptRows.map((r) => ({ id: uuidv7(), handInId, ownerId, receiptId: r.id })),
    ...tripRows.map((t) => ({ id: uuidv7(), handInId, ownerId, tripId: t.id, rate: t.rate })),
  ]);
  const set = { state: "handed_in" as const, handedInAt: now, updatedAt: now };
  if (receiptIds.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receiptIds));
  if (tripIds.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, tripIds));
  return { handInId, count, totalCents: totals.totalCents };
}

/** The open hand-in that holds exactly these, if there is one. */
async function sameHandIn(tx: Tx, ownerId: string, receiptIds: string[], tripIds: string[]): Promise<HandInResult | null> {
  const open = await tx.select({ id: receiptHandIn.id }).from(receiptHandIn).where(and(eq(receiptHandIn.ownerId, ownerId), eq(receiptHandIn.state, "open")));
  if (!open.length) return null;
  const items = await heldItems(tx, open.map((h) => h.id));
  const wanted = [...receiptIds, ...tripIds].sort().join();
  for (const h of open) {
    const mine = items.filter((i) => i.item.handInId === h.id);
    if (mine.map((i) => (i.item.receiptId ?? i.item.tripId)!).sort().join() !== wanted) continue;
    const content = await contentOf(tx, mine);
    return { handInId: h.id, count: mine.length, totalCents: handInTotals(content.receipts, content.trips).totalCents };
  }
  return null;
}
