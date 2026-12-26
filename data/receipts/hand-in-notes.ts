/** Why finance sent a receipt or trip back. */

import { desc, eq } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { receiptHandIn, receiptHandInItem } from "./schema";

/** The latest note finance sent each of these back with, for those that have not been handed in again since. */
export async function notesFor(db: Db | Tx, ownerId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ receiptId: receiptHandInItem.receiptId, tripId: receiptHandInItem.tripId, sentBackAt: receiptHandInItem.sentBackAt, note: receiptHandInItem.sentBackNote })
    .from(receiptHandInItem)
    .innerJoin(receiptHandIn, eq(receiptHandIn.id, receiptHandInItem.handInId))
    .where(eq(receiptHandInItem.ownerId, ownerId))
    .orderBy(desc(receiptHandIn.handedInAt), desc(receiptHandIn.id));
  const seen = new Set<string>();
  const notes = new Map<string, string>();
  for (const r of rows) {
    const id = (r.receiptId ?? r.tripId)!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (r.sentBackAt && r.note) notes.set(id, r.note);
  }
  return notes;
}
