// Counting and deleting rows for the purge.

import { sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Tx } from "@/data/platform/db";

/** Applications selected per batch; a run takes batch after batch within its time budget. */
export const PURGE_BATCH = 200;

/** Deletes the matching rows of `table`; returns how many. */
export async function deleteWhere(tx: Tx, table: PgTable, where: SQL | undefined): Promise<number> {
  const deleted = await tx.delete(table).where(where).returning({ one: sql<number>`1` });
  return deleted.length;
}

/** Rows deleted, by table name, and stored files queued (ids and counts only). */
export type DeletedRows = { rows: Record<string, number>; filesQueued: number };

export function addRows(into: DeletedRows, from: DeletedRows): DeletedRows {
  for (const [table, n] of Object.entries(from.rows)) into.rows[table] = (into.rows[table] ?? 0) + n;
  into.filesQueued += from.filesQueued;
  return into;
}
