// The queue of stored files waiting to be deleted.

import { asc, count, eq, notInArray, sql } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/** Stored files claimed per batch; a run takes batch after batch within its time budget. */
export const STORAGE_DELETE_BATCH = 200;

/**
 * E06-REQ-15a: stored files waiting to be deleted, fewest attempts first then
 * oldest (a key that keeps failing never holds the head of the queue),
 * leaving out `skip` (keys this run already tried). Deleting one twice is harmless.
 */
export async function claimStorageDeletionsTx(tx: Tx, limit: number = STORAGE_DELETE_BATCH, skip: string[] = []): Promise<string[]> {
  const rows = await tx
    .select({ storageKey: schema.storageDeletion.storageKey })
    .from(schema.storageDeletion)
    .where(skip.length > 0 ? notInArray(schema.storageDeletion.storageKey, skip) : undefined)
    .orderBy(asc(schema.storageDeletion.attempts), asc(schema.storageDeletion.queuedAt), asc(schema.storageDeletion.storageKey))
    .limit(limit);
  return rows.map((r) => r.storageKey);
}

/** The stored file is gone: drop it from the queue. */
export async function storageDeletedTx(tx: Tx, storageKey: string): Promise<void> {
  await tx.delete(schema.storageDeletion).where(eq(schema.storageDeletion.storageKey, storageKey));
}

export const SAFE_ERROR_CODE = /^[A-Za-z0-9_]{1,60}$/;

/** E06-REQ-15a: the delete failed; keep it queued with one more attempt and the error's code only. */
export async function storageDeleteFailedTx(tx: Tx, storageKey: string, errorCode: string): Promise<void> {
  await tx
    .update(schema.storageDeletion)
    .set({ attempts: sql`${schema.storageDeletion.attempts} + 1`, lastErrorCode: SAFE_ERROR_CODE.test(errorCode) ? errorCode : "unknown" })
    .where(eq(schema.storageDeletion.storageKey, storageKey));
}

/** How many stored files are waiting to be deleted. */
export async function pendingStorageDeletionsTx(tx: Tx): Promise<number> {
  const [{ n }] = await tx.select({ n: count() }).from(schema.storageDeletion);
  return n;
}
