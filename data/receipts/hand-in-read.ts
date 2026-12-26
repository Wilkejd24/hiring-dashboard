/** Reading hand-ins and what each still holds. */

import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { user } from "../core/schema";
import type { Db, Tx } from "../platform/db";
import { type HandInReceipt, type HandInTrip } from "./hand-in-model";
import type { HandInState } from "./model";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "./schema";
import { receiptViews, tripView } from "./hand-in-views";

/** What these hand-ins hold now (not sent back, not taken back). */
export async function heldItems(db: Db | Tx, handInIds: string[]) {
  if (!handInIds.length) return [];
  return db
    .select({ item: receiptHandInItem, receipt, trip: receiptTrip })
    .from(receiptHandInItem)
    .leftJoin(receipt, eq(receipt.id, receiptHandInItem.receiptId))
    .leftJoin(receiptTrip, eq(receiptTrip.id, receiptHandInItem.tripId))
    .where(and(inArray(receiptHandInItem.handInId, handInIds), isNull(receiptHandInItem.releasedAt)));
}

/** How many hand-ins `readHandIns` lists as open: those still holding something. */
export async function countOpenHandIns(db: Db | Tx): Promise<number> {
  const open = await db.select({ id: receiptHandIn.id }).from(receiptHandIn).where(eq(receiptHandIn.state, "open"));
  const held = await heldItems(db, open.map((h) => h.id));
  return new Set(held.map((h) => h.item.handInId)).size;
}

export type Held = Awaited<ReturnType<typeof heldItems>>;

export type HandInContent = {
  receipts: (HandInReceipt & { itemId: string })[];
  trips: (HandInTrip & { itemId: string })[];
};

export async function contentOf(db: Db | Tx, held: Held): Promise<HandInContent> {
  const rows = held.flatMap((h) => (h.receipt ? [h.receipt] : [])).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.id.localeCompare(b.id));
  const receipts = await receiptViews(db, rows, new Map());
  const itemOf = new Map(held.map((h) => [(h.item.receiptId ?? h.item.tripId)!, h.item.id]));
  const trips = held
    .flatMap((h) => (h.trip ? [tripView(h.trip, h.item.rate, new Map())] : []))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { receipts: receipts.map((r) => ({ ...r, itemId: itemOf.get(r.id)! })), trips: trips.map((t) => ({ ...t, itemId: itemOf.get(t.id)! })) };
}

export type HandInSummary = {
  id: string;
  ownerId: string;
  ownerName: string;
  /** Story 19.9: false once the owner has been deactivated. */
  ownerActive: boolean;
  /** Story 19.9: who handed it in for the owner; null when the owner did. */
  handedInBy: string | null;
  handedInByName: string | null;
  handedInAt: Date;
  state: HandInState;
  finishedAt: Date | null;
  finishedBy: string | null;
  finishedByName: string | null;
  /** Finance has sent something back or marked it paid back, so it can no longer be taken back. */
  acted: boolean;
  /** Story 21.11: its PDF was emailed, which undoing does not take back. */
  emailed: boolean;
  content: HandInContent;
};

/** Hand-ins that still hold something, or were sent back from. Newest first. */
export async function readHandIns(db: Db | Tx, where: { id?: string; ownerId?: string; state?: HandInState }): Promise<HandInSummary[]> {
  const rows = await db
    .select({ handIn: receiptHandIn, ownerName: user.name, ownerActive: user.active })
    .from(receiptHandIn)
    .innerJoin(user, eq(user.id, receiptHandIn.ownerId))
    .where(
      and(
        ne(receiptHandIn.state, "taken_back"),
        where.id ? eq(receiptHandIn.id, where.id) : undefined,
        where.ownerId ? eq(receiptHandIn.ownerId, where.ownerId) : undefined,
        where.state ? eq(receiptHandIn.state, where.state) : undefined,
      ),
    )
    .orderBy(desc(receiptHandIn.handedInAt), desc(receiptHandIn.id));
  const ids = rows.map((r) => r.handIn.id);
  const held = await heldItems(db, ids);
  const sentBack = ids.length ? await db.select({ handInId: receiptHandInItem.handInId, at: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(inArray(receiptHandInItem.handInId, ids)) : [];
  const finishers = rows.flatMap((r) => [r.handIn.finishedBy, r.handIn.handedInBy].filter((id): id is string => id !== null));
  const names = finishers.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, finishers)) : [];
  const out: HandInSummary[] = [];
  const nameOf = (id: string | null) => names.find((n) => n.id === id)?.name ?? null;
  for (const { handIn, ownerName, ownerActive } of rows) {
    const mine = held.filter((h) => h.item.handInId === handIn.id);
    if (!mine.length) continue; // Everything in it was sent back.
    out.push({
      id: handIn.id,
      ownerId: handIn.ownerId,
      ownerName,
      ownerActive,
      handedInBy: handIn.handedInBy,
      handedInByName: nameOf(handIn.handedInBy),
      handedInAt: handIn.handedInAt,
      state: handIn.state,
      finishedAt: handIn.finishedAt,
      finishedBy: handIn.finishedBy,
      finishedByName: nameOf(handIn.finishedBy),
      acted: handIn.state !== "open" || sentBack.some((s) => s.handInId === handIn.id && s.at !== null),
      emailed: handIn.emailedAt !== null,
      content: await contentOf(db, mine),
    });
  }
  return out;
}
