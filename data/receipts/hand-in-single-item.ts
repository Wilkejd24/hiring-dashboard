/** One handed-in receipt or trip by itself (story 21.12), leaving the rest of its hand-in alone. */

import { and, eq, isNull } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "./schema";

export type Kind = "receipt" | "trip";

/**
 * The hand-in that holds one of the owner's receipts or trips, locked before the thing itself is, as taking back does,
 * so the two can't cross. The caller locks the thing next and then asks `heldItemTx`. Null when nothing holds it.
 */
export async function lockHandInOfTx(tx: Tx, ownerId: string, kind: Kind, id: string): Promise<string | null> {
  const item = await heldItemTx(tx, ownerId, kind, id);
  if (item) await tx.select({ id: receiptHandIn.id }).from(receiptHandIn).where(eq(receiptHandIn.id, item.handInId)).for("update");
  return item?.handInId ?? null;
}

/** The row by which a hand-in holds it now. */
export async function heldItemTx(db: Db | Tx, ownerId: string, kind: Kind, id: string) {
  const column = kind === "receipt" ? receiptHandInItem.receiptId : receiptHandInItem.tripId;
  const [item] = await db
    .select({ id: receiptHandInItem.id, handInId: receiptHandInItem.handInId })
    .from(receiptHandInItem)
    .where(and(eq(column, id), eq(receiptHandInItem.ownerId, ownerId), isNull(receiptHandInItem.releasedAt)));
  return item ?? null;
}

/** After its last thing has left, an open hand-in is as if taken back. One that was sent back from stays as it is. */
export async function closeIfEmptyTx(tx: Tx, handInId: string): Promise<void> {
  const rows = await tx.select({ releasedAt: receiptHandInItem.releasedAt, sentBackAt: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(eq(receiptHandInItem.handInId, handInId));
  if (rows.some((r) => r.releasedAt === null || r.sentBackAt !== null)) return;
  await tx.update(receiptHandIn).set({ state: "taken_back" }).where(and(eq(receiptHandIn.id, handInId), eq(receiptHandIn.state, "open")));
}

/**
 * Puts one receipt or trip back to hand in, and leaves the rest of its hand-in alone. The caller has locked the hand-in
 * and then the thing. One with no hand-in (moved from the old app) only changes state.
 */
export async function putBackTx(tx: Tx, ownerId: string, kind: Kind, id: string, now: Date = new Date()): Promise<string | null> {
  const item = await heldItemTx(tx, ownerId, kind, id);
  if (item) await tx.update(receiptHandInItem).set({ releasedAt: now }).where(eq(receiptHandInItem.id, item.id));
  const table = kind === "receipt" ? receipt : receiptTrip;
  await tx.update(table).set({ state: "to_hand_in", handedInAt: null, finishedAt: null, updatedAt: now }).where(and(eq(table.id, id), eq(table.ownerId, ownerId)));
  if (item) await closeIfEmptyTx(tx, item.handInId);
  return item?.handInId ?? null;
}
