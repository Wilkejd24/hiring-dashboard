import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { storageDeletion } from "@/data/hiring/schema";
import type { Db, Tx } from "@/data/platform/db";
import { communicationAttachment } from "./attachment-schema";

/**
 * Story 22.13: the queries behind attachments. No permission is checked here: callers reach these through
 * `data/access/`.
 */

export type AttachmentRow = typeof communicationAttachment.$inferSelect;

const inOrder = [asc(communicationAttachment.position), asc(communicationAttachment.createdAt), asc(communicationAttachment.id)];

/** What is on these requests, each spot in the order it was added. */
export async function listAttachments(db: Db | Tx, requestIds: string[]): Promise<AttachmentRow[]> {
  if (requestIds.length === 0) return [];
  return db.select().from(communicationAttachment).where(inArray(communicationAttachment.requestId, requestIds)).orderBy(...inOrder);
}

export async function readAttachment(tx: Tx, id: string): Promise<AttachmentRow | null> {
  const [row] = await tx.select().from(communicationAttachment).where(eq(communicationAttachment.id, id));
  return row ?? null;
}

/** Removes rows and queues their stored files in the same transaction; the keys, to delete once it commits. */
export async function dropAttachmentsTx(tx: Tx, which: SQL | undefined): Promise<string[]> {
  // Never everything: an empty condition is a mistake.
  if (!which) throw new Error("attachments: nothing to choose by");
  const gone = await tx.delete(communicationAttachment).where(which).returning();
  const keys = gone.flatMap((r) => [r.storageKey, r.thumbnailKey]).filter((k): k is string => k !== null);
  if (keys.length > 0) await tx.insert(storageDeletion).values(keys.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
  return keys;
}

export const onRequest = (requestId: string, ids?: string[]) => and(eq(communicationAttachment.requestId, requestId), ids ? inArray(communicationAttachment.id, ids) : undefined);
