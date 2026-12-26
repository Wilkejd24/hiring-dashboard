/** What happens to a hand-in after it is made: taken back, paid back, undone or sent back. */

import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "../platform/db";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "./schema";
import { heldItems, type Held } from "./hand-in-read";

/** The hand-in, locked, with what it holds. */
async function lockHandIn(tx: Tx, id: string) {
  const [row] = await tx.select().from(receiptHandIn).where(eq(receiptHandIn.id, id)).for("update");
  if (!row) return null;
  return { row, held: await heldItems(tx, [id]) };
}

const receiptIdsOf = (held: Held) => held.flatMap((h) => (h.item.receiptId ? [h.item.receiptId] : [])).sort();
const tripIdsOf = (held: Held) => held.flatMap((h) => (h.item.tripId ? [h.item.tripId] : [])).sort();

/** The whole hand-in back to its owner, while finance has not acted on it. Taking back twice is taking back once. */
export async function takeBackTx(tx: Tx, ownerId: string, id: string, now: Date = new Date()): Promise<"ok" | "gone" | "acted"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.ownerId !== ownerId) return "gone";
  if (found.row.state === "taken_back") return "ok";
  const sentBack = await tx.select({ at: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(eq(receiptHandInItem.handInId, id));
  if (found.row.state !== "open" || sentBack.some((s) => s.at !== null)) return "acted";
  await release(tx, found.held, now, {});
  await tx.update(receiptHandIn).set({ state: "taken_back" }).where(eq(receiptHandIn.id, id));
  return "ok";
}

/** Lets go of these and puts them back to hand in. */
async function release(tx: Tx, held: Held, now: Date, sentBack: { sentBackAt?: Date; sentBackBy?: string; sentBackNote?: string }) {
  if (!held.length) return;
  await tx
    .update(receiptHandInItem)
    .set({ releasedAt: now, ...sentBack })
    .where(inArray(receiptHandInItem.id, held.map((h) => h.item.id)));
  const set = { state: "to_hand_in" as const, handedInAt: null, finishedAt: null, updatedAt: now };
  const receipts = receiptIdsOf(held);
  const trips = tripIdsOf(held);
  if (receipts.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receipts));
  if (trips.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, trips));
}

/** Who a hand-in is by, for deciding whether this finance person may act on it. */
export type HandInWho = { ownerId: string; handedInBy: string | null };

/** Own money and trips become paid back, church card receipts done. Marking twice marks once. */
export async function markPaidTx(tx: Tx, id: string, by: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back" || !found.held.length) return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state === "finished") return "ok";
  const receipts = receiptIdsOf(found.held);
  const trips = tripIdsOf(found.held);
  const set = { finishedAt: now, updatedAt: now };
  if (receipts.length) {
    await tx.update(receipt).set({ ...set, state: "paid_back" }).where(and(inArray(receipt.id, receipts), eq(receipt.paidBy, "own")));
    await tx.update(receipt).set({ ...set, state: "done" }).where(and(inArray(receipt.id, receipts), eq(receipt.paidBy, "church_card")));
  }
  if (trips.length) await tx.update(receiptTrip).set({ ...set, state: "paid_back" }).where(inArray(receiptTrip.id, trips));
  await tx.update(receiptHandIn).set({ state: "finished", finishedAt: now, finishedBy: by }).where(eq(receiptHandIn.id, id));
  return "ok";
}

export async function undoPaidTx(tx: Tx, id: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back" || !found.held.length) return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state === "open") return "ok";
  const set = { state: "handed_in" as const, finishedAt: null, updatedAt: now };
  const receipts = receiptIdsOf(found.held);
  const trips = tripIdsOf(found.held);
  if (receipts.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receipts));
  if (trips.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, trips));
  await tx.update(receiptHandIn).set({ state: "open", finishedAt: null, finishedBy: null }).where(eq(receiptHandIn.id, id));
  return "ok";
}

/** One receipt or trip back to its owner with a note; the rest stays. */
export async function sendBackTx(tx: Tx, id: string, itemId: string, by: string, note: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own" | "finished"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back") return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state !== "open") return "finished";
  const one = found.held.filter((h) => h.item.id === itemId);
  if (!one.length) return "gone";
  await release(tx, one, now, { sentBackAt: now, sentBackBy: by, sentBackNote: note });
  return "ok";
}
