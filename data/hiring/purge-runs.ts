// Records purge failures and each run's counts.

import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { SAFE_ERROR_CODE } from "./storage-deletions";

/**
 * Records that purging `applicationId` failed at `now` (its own transaction,
 * after the purge's rolled back), with the error's code only. The selection
 * leaves it alone for `PURGE_RETRY_DAYS`. Nothing when the application is gone.
 */
export async function recordPurgeFailureTx(tx: Tx, applicationId: string, now: Date, errorCode: string): Promise<void> {
  const code = SAFE_ERROR_CODE.test(errorCode) ? errorCode : "unknown";
  const [exists] = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, applicationId));
  if (!exists) return;
  await tx
    .insert(schema.purgeFailure)
    .values({ applicationId, failures: 1, lastFailedAt: now, lastErrorCode: code })
    .onConflictDoUpdate({
      target: schema.purgeFailure.applicationId,
      set: { failures: sql`${schema.purgeFailure.failures} + 1`, lastFailedAt: now, lastErrorCode: code },
    });
}

/** One run's counts (no personal data). */
export type PurgeRunCounts = {
  applicationsPurged: number;
  applicationsSkipped: number;
  applicationsFailed: number;
  peoplePurged: number;
  documentsPurged: number;
  filesDeleted: number;
  filesPending: number;
  applicantLinksPruned: number;
  shareLinksPurged: number;
};

export type PurgeRunRow = PurgeRunCounts & { id: string; startedAt: Date; finishedAt: Date };

export async function saveRunTx(tx: Tx, run: PurgeRunRow): Promise<void> {
  await tx.insert(schema.purgeRun).values(run);
}

/** The latest purge run, or null when none has run. */
export async function lastRunTx(tx: Tx): Promise<PurgeRunRow | null> {
  const [row] = await tx.select().from(schema.purgeRun).orderBy(sql`${schema.purgeRun.finishedAt} desc`).limit(1);
  return row ?? null;
}
