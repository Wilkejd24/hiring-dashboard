/** What is done to a whole receipt with one press: delete it, change who paid, put it back. */

import { and, eq, sql } from "drizzle-orm";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { storageDeletion } from "@/data/hiring/schema";
import { closeIfEmptyTx, putBackTx } from "@/data/receipts/hand-in";
import { printKeyOf, type PaidBy } from "@/data/receipts/model";
import { receipt, receiptFile, receiptHandInItem } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { removeStored } from "./remove-stored";
import { changeableTx, FILE_DELETE_FAILED, handInDetails, own, stateFor } from "./receipts-own";

/** Deletes one's own receipt, and its stored files through the storage deletion queue. A handed-in one leaves its hand-in. */
export async function deleteReceipt(actor: Actor | null, id: string): Promise<ActionResult<{ id: string }>> {
  const done = await own<ActionResult<{ id: string }> & { keys?: string[]; handInId?: string | null }>(actor, "receipt.deleted", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot be deleted.");
    if (found.handedIn) await putBackTx(tx, a.userId, "receipt", id);
    const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id));
    // The print copy has no column of its own: deleting one that was never stored does nothing.
    const keys = files.flatMap((f) => [f.originalKey, f.readableKey, f.readableKey && printKeyOf(f.readableKey), f.thumbnailKey]).filter((k): k is string => k !== null);
    if (keys.length) await tx.insert(storageDeletion).values(keys.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
    // A hand-in that let go of it (sent back or taken back) still names it.
    await tx.delete(receiptHandInItem).where(and(eq(receiptHandInItem.receiptId, id), sql`${receiptHandInItem.releasedAt} is not null`));
    await tx.delete(receipt).where(eq(receipt.id, id));
    if (found.handInId) await closeIfEmptyTx(tx, found.handInId);
    return { ...ok({ id }), keys, handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  if (!done.ok) return done;
  await removeStored(done.keys ?? [], FILE_DELETE_FAILED);
  return ok(done.data);
}

/** "Church card" or "My own money", changed from the list, on the same terms as saving. */
export async function setReceiptPaidBy(actor: Actor | null, id: string, paidBy: PaidBy): Promise<ActionResult<{ id: string }>> {
  if (paidBy !== "own" && paidBy !== "church_card") return fail("invalid_input", "Choose how it was paid.");
  const done = await own<ActionResult<{ id: string }> & { handInId?: string | null }>(actor, "receipt.paid_by_changed", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot be changed.");
    await tx.update(receipt).set({ paidBy, state: stateFor(found.row.state, paidBy), updatedAt: new Date() }).where(eq(receipt.id, id));
    return { ...ok({ id }), handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  return done.ok ? ok(done.data) : done;
}

/** Story 21.12: one handed-in receipt back to "to hand in" by itself. Pressed twice, it is put back once. */
export async function putBackReceipt(actor: Actor | null, id: string): Promise<ActionResult<{ id: string }>> {
  const done = await own<ActionResult<{ id: string }> & { handInId?: string | null }>(actor, "receipt.put_back", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "Finance is in use, so it stays handed in.");
    if (found.handedIn) await putBackTx(tx, a.userId, "receipt", id);
    return { ...ok({ id }), handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  return done.ok ? ok(done.data) : done;
}
