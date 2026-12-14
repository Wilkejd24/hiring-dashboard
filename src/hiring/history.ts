import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/src/platform/db";
import type { HistoryKind } from "./model";
import * as schema from "./schema";

/**
 * The profile history writer (AD-15). Kept in its own file so role,
 * candidate, note and move operations can all use it without import cycles.
 */

export type HistoryEntry = {
  applicationId: string;
  actorUserId: string | null;
  kind: HistoryKind;
  fromValue?: string | null;
  toValue?: string | null;
  reason?: string | null;
  subjectId?: string | null;
};

/** AD-15: the one writer of `application_history`. Call it in the same transaction as the change. */
export async function appendHistoryTx(tx: Tx, entry: HistoryEntry): Promise<string> {
  const id = uuidv7();
  await tx.insert(schema.applicationHistory).values({
    id,
    applicationId: entry.applicationId,
    occurredAt: new Date(),
    actorUserId: entry.actorUserId,
    kind: entry.kind,
    fromValue: entry.fromValue ?? null,
    toValue: entry.toValue ?? null,
    reason: entry.reason ?? null,
    subjectId: entry.subjectId ?? null,
  });
  return id;
}

