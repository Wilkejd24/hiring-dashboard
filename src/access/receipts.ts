import { and, asc, desc, eq, getTableColumns, isNull, ne } from "drizzle-orm";
import * as z from "zod";
import { receiptsOpenFor, type Permission } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import { withAccess, type Actor, type UserActor } from "./index";

/**
 * Receipts and trips through the data access layer (story 21.1). A record is reached in two ways:
 * - one's own (`receipts.use`): the owner is the signed-in person, taken from the actor and never from the request;
 * - handed in, for finance (`receipts.finance`): only what a hand-in holds now.
 * A hiring role gives nothing here. A module closed to the person answers as if there were nothing. Events hold ids
 * and counts only. Stories 21.2 to 21.5 add their reads and changes here.
 * Story 21.5 adds a third way that reaches no record: for an account a person has spent in, the total of all staff,
 * without names (summed from the splits by account and receipt date).
 */

export type ReceiptRow = typeof receipt.$inferSelect;
export type TripRow = typeof receiptTrip.$inferSelect;

const isId = (id: string) => z.uuid().safeParse(id).success;

async function open(tx: Tx, actor: UserActor) {
  return receiptsOpenFor((await readReceiptSettings(tx)).openTo, actor);
}

function read<T>(actor: Actor | null, permission: Permission, action: string, type: string, id: string | null, run: (tx: Tx, actor: UserActor) => Promise<T | null>) {
  return withAccess<T | null>(
    actor,
    { permission, action, record: { type, id }, details: (r) => (Array.isArray(r) ? { count: r.length } : {}) },
    async (tx, a) => ((await open(tx, a)) ? run(tx, a) : null),
  );
}

// One's own.

export async function listMyReceipts(actor: Actor | null): Promise<ReceiptRow[]> {
  const found = await read(actor, "receipts.use", "receipt.listed", "receipt", null, (tx, a) =>
    tx.select().from(receipt).where(eq(receipt.ownerId, a.userId)).orderBy(desc(receipt.date), desc(receipt.createdAt)),
  );
  return found ?? [];
}

export async function getMyReceipt(actor: Actor | null, id: string): Promise<ReceiptRow | null> {
  return read(actor, "receipts.use", "receipt.viewed", "receipt", id, async (tx, a) => {
    if (!isId(id)) return null;
    const [row] = await tx.select().from(receipt).where(and(eq(receipt.id, id), eq(receipt.ownerId, a.userId)));
    return row ?? null;
  });
}

export async function listMyTrips(actor: Actor | null): Promise<TripRow[]> {
  const found = await read(actor, "receipts.use", "receipt_trip.listed", "receipt_trip", null, (tx, a) =>
    tx.select().from(receiptTrip).where(eq(receiptTrip.ownerId, a.userId)).orderBy(desc(receiptTrip.date), asc(receiptTrip.createdAt)),
  );
  return found ?? [];
}

export async function getMyTrip(actor: Actor | null, id: string): Promise<TripRow | null> {
  return read(actor, "receipts.use", "receipt_trip.viewed", "receipt_trip", id, async (tx, a) => {
    if (!isId(id)) return null;
    const [row] = await tx.select().from(receiptTrip).where(and(eq(receiptTrip.id, id), eq(receiptTrip.ownerId, a.userId)));
    return row ?? null;
  });
}

// Handed in, for finance.

/** Held by a hand-in now: not sent back, and the hand-in not taken back. */
const held = and(isNull(receiptHandInItem.releasedAt), ne(receiptHandIn.state, "taken_back"));

function handedInReceipts(tx: Tx, id?: string) {
  return tx
    .select(getTableColumns(receipt))
    .from(receipt)
    .innerJoin(receiptHandInItem, eq(receiptHandInItem.receiptId, receipt.id))
    .innerJoin(receiptHandIn, eq(receiptHandIn.id, receiptHandInItem.handInId))
    .where(and(held, id === undefined ? undefined : eq(receipt.id, id)))
    .orderBy(desc(receiptHandIn.handedInAt), desc(receipt.date));
}

function handedInTrips(tx: Tx, id?: string) {
  return tx
    .select(getTableColumns(receiptTrip))
    .from(receiptTrip)
    .innerJoin(receiptHandInItem, eq(receiptHandInItem.tripId, receiptTrip.id))
    .innerJoin(receiptHandIn, eq(receiptHandIn.id, receiptHandInItem.handInId))
    .where(and(held, id === undefined ? undefined : eq(receiptTrip.id, id)))
    .orderBy(desc(receiptHandIn.handedInAt), desc(receiptTrip.date));
}

export async function listHandedInReceipts(actor: Actor | null): Promise<ReceiptRow[]> {
  return (await read(actor, "receipts.finance", "receipt.handed_in_listed", "receipt", null, (tx) => handedInReceipts(tx))) ?? [];
}

export async function getHandedInReceipt(actor: Actor | null, id: string): Promise<ReceiptRow | null> {
  return read(actor, "receipts.finance", "receipt.handed_in_viewed", "receipt", id, async (tx) => (isId(id) ? ((await handedInReceipts(tx, id))[0] ?? null) : null));
}

export async function listHandedInTrips(actor: Actor | null): Promise<TripRow[]> {
  return (await read(actor, "receipts.finance", "receipt_trip.handed_in_listed", "receipt_trip", null, (tx) => handedInTrips(tx))) ?? [];
}

export async function getHandedInTrip(actor: Actor | null, id: string): Promise<TripRow | null> {
  return read(actor, "receipts.finance", "receipt_trip.handed_in_viewed", "receipt_trip", id, async (tx) => (isId(id) ? ((await handedInTrips(tx, id))[0] ?? null) : null));
}
