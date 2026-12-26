import { v7 as uuidv7 } from "uuid";
import { errorFields } from "@/data/core/log";
import {
  claimStorageDeletionsTx,
  pendingStorageDeletionsTx,
  storageDeletedTx,
  storageDeleteFailedTx,
} from "@/data/hiring/storage-deletions";
import {
  dueForPurgeTx,
  PURGE_RETRY_DAYS,
  purgeApplicationTx,
} from "@/data/hiring/purge";
import { endedEmptyRolesWithLinksTx, purgeEndedRoleShareLinksTx } from "@/data/hiring/purge-share-links";
import {
  lastRunTx,
  recordPurgeFailureTx,
  saveRunTx,
  type PurgeRunCounts,
  type PurgeRunRow,
} from "@/data/hiring/purge-runs";
import { pruneApplicantLinksTx } from "@/data/hiring/purge-applicant-links";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";
import { getDb, type Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { RETENTION_JOB_ACTOR, recordSystemEvent } from "./index";
import { deleteGoogleEventsAfterCommit } from "./interviews";

/**
 * The daily purge as the `system` actor (story 6.7, E06-REQ-11..15a, INV-6,
 * INV-9, AD-8). `/internal/purge` runs it once a day from the Worker's cron.
 *
 * 1. Nothing at all before `PURGE_STARTS_ON`.
 * 2. Selects due, unheld applications (story 6.6's clock) batch after batch
 *    within a time budget, then purges each in its own transaction, which re-checks due and held under lock and
 *    writes one `record.purged` event (ids and per-table counts) beside the
 *    deletes. One failing application never stops the others; it is
 *    recorded in `purge_failure` and set aside for `PURGE_RETRY_DAYS`.
 * 3. Deletes the share links (and viewer names) of Filled or Closed roles
 *    with no application and no hold (`share_link.purged`, ids and counts).
 * 4. Prunes applicant links that can never work again (`applicant_link.pruned`, a count).
 * 5. Deletes queued stored files through the file store, after the deletes
 *    committed, until the queue is empty or the time budget is spent, fewest
 *    attempts first; a failure stays queued for the next run (E06-REQ-15a).
 * 6. Saves the run's counts (`purge_run`, shown on /records), records
 *    `purge.ran` and logs one summary line, counts only.
 *
 * The audit log is never touched except to append. Never throws.
 */

export type PurgeRun = PurgeRunCounts & { ran: boolean };

const zero = (): PurgeRunCounts => ({
  applicationsPurged: 0,
  applicationsSkipped: 0,
  applicationsFailed: 0,
  peoplePurged: 0,
  documentsPurged: 0,
  filesDeleted: 0,
  filesPending: 0,
  applicantLinksPruned: 0,
  shareLinksPurged: 0,
});

/** How long one run may spend on applications, and in all before it stops deleting files (well inside a cron's 15 minutes). */
export const PURGE_APPLICATION_BUDGET_MS = 5 * 60 * 1000;
export const PURGE_TOTAL_BUDGET_MS = 10 * 60 * 1000;

export type PurgeOptions = {
  /** Test seam: runs after each batch of due applications is selected, before any of it is purged. */
  afterSelect?: (applicationIds: string[]) => Promise<void>;
  /** Test seam: smaller batches. */
  batchSize?: number;
  fileBatchSize?: number;
};

/** E06-REQ-15a: deletes queued files batch after batch until the queue is empty, each key at most once per run, or `deadline`. */
async function deleteStoredFiles(counts: PurgeRunCounts, deadline: number, batchSize: number | undefined): Promise<void> {
  const store = getFileStore();
  const tried: string[] = [];
  while (Date.now() < deadline) {
    const keys = await getDb().transaction((tx) => claimStorageDeletionsTx(tx, batchSize, tried));
    if (keys.length === 0) return;
    for (const key of keys) {
      tried.push(key);
      try {
        await store.delete(key);
        await getDb().transaction((tx) => storageDeletedTx(tx, key));
        counts.filesDeleted += 1;
      } catch (error) {
        const fields = errorFields(error);
        try {
          await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error));
        } catch (inner) {
          console.error("purge.file_failed", errorFields(inner));
        }
      }
      if (Date.now() >= deadline) return;
    }
  }
}

/** Purges one application and records it; "skipped" when it was no longer due under lock, "failed" when it threw (recorded, set aside). */
async function purgeOne(applicationId: string, now: Date, counts: PurgeRunCounts): Promise<void> {
  try {
    const purged = await getDb().transaction(async (tx) => {
      const result = await purgeApplicationTx(tx, applicationId, now);
      if (!result) return null;
      await recordSystemEvent(tx, RETENTION_JOB_ACTOR, {
        action: "record.purged",
        record: { type: "application", id: result.applicationId },
        details: {
          applicationId: result.applicationId,
          roleId: result.roleId,
          personId: result.personId,
          personPurged: result.personPurged,
          rows: result.rows,
          filesQueued: result.filesQueued,
        },
      });
      return result;
    });
    if (!purged) {
      counts.applicationsSkipped += 1;
      return;
    }
    counts.applicationsPurged += 1;
    // Epic 14 (E14-REQ-19): a Google event that had not happened yet is deleted after the commit; a failure is logged only.
    await deleteGoogleEventsAfterCommit(purged.googleEventIds);
    if (purged.personPurged) counts.peoplePurged += 1;
    counts.documentsPurged += purged.rows.document ?? 0;
    counts.shareLinksPurged += purged.rows.share_link ?? 0;
  } catch (error) {
    counts.applicationsFailed += 1;
    const fields = errorFields(error);
    console.error("purge.failed", { where: "application", ...fields });
    try {
      await getDb().transaction((tx) => recordPurgeFailureTx(tx, applicationId, now, fields.code ?? fields.error));
    } catch (inner) {
      console.error("purge.failed", { where: "record_failure", ...errorFields(inner) });
    }
  }
}

/** Runs the daily purge at `now`. */
export async function runDailyPurge(now: Date = new Date(), options: PurgeOptions = {}): Promise<PurgeRun> {
  const counts = zero();
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return { ...counts, ran: false };
  const startedAt = new Date();
  const applicationDeadline = startedAt.getTime() + PURGE_APPLICATION_BUDGET_MS;
  const deadline = startedAt.getTime() + PURGE_TOTAL_BUDGET_MS;

  // Batch after batch: a purged application is gone, a failed one is set aside for
  // PURGE_RETRY_DAYS, a skipped one is held or no longer due, so each batch is new.
  const tried = new Set<string>();
  while (Date.now() < applicationDeadline) {
    let due: string[];
    try {
      due = (await getDb().transaction((tx) => dueForPurgeTx(tx, now, { limit: options.batchSize }))).map((d) => d.applicationId);
    } catch (error) {
      console.error("purge.failed", { where: "select", ...errorFields(error) });
      break;
    }
    const fresh = due.filter((id) => !tried.has(id));
    if (fresh.length === 0) break;
    if (options.afterSelect) await options.afterSelect(fresh);
    for (const applicationId of fresh) {
      tried.add(applicationId);
      await purgeOne(applicationId, now, counts);
      if (Date.now() >= applicationDeadline) break;
    }
  }

  let roles: string[] = [];
  try {
    roles = await getDb().transaction((tx) => endedEmptyRolesWithLinksTx(tx, now));
  } catch (error) {
    console.error("purge.failed", { where: "share_links", ...errorFields(error) });
  }
  for (const roleId of roles) {
    try {
      counts.shareLinksPurged += await getDb().transaction(async (tx) => {
        const result = await purgeEndedRoleShareLinksTx(tx, roleId);
        const links = result.rows.share_link ?? 0;
        if (links > 0) {
          await recordSystemEvent(tx, RETENTION_JOB_ACTOR, { action: "share_link.purged", record: { type: "role", id: roleId }, details: { roleId, rows: result.rows } });
        }
        return links;
      });
    } catch (error) {
      console.error("purge.failed", { where: "share_links", ...errorFields(error) });
    }
  }

  try {
    counts.applicantLinksPruned = await getDb().transaction(async (tx) => {
      const n = await pruneApplicantLinksTx(tx, now);
      if (n > 0) {
        await recordSystemEvent(tx, RETENTION_JOB_ACTOR, { action: "applicant_link.pruned", record: { type: "applicant_link", id: null }, details: { count: n } });
      }
      return n;
    });
  } catch (error) {
    console.error("purge.failed", { where: "applicant_links", ...errorFields(error) });
  }

  try {
    await deleteStoredFiles(counts, deadline, options.fileBatchSize);
  } catch (error) {
    console.error("purge.failed", { where: "files", ...errorFields(error) });
  }

  try {
    await getDb().transaction(async (tx) => {
      counts.filesPending = await pendingStorageDeletionsTx(tx);
      const id = uuidv7();
      await saveRunTx(tx, { id, startedAt, finishedAt: new Date(), ...counts });
      await recordSystemEvent(tx, RETENTION_JOB_ACTOR, { action: "purge.ran", record: { type: "purge_run", id }, details: { ...counts } });
    });
  } catch (error) {
    console.error("purge.failed", { where: "record_run", ...errorFields(error) });
  }

  console.info("purge.ran", { ...counts });
  return { ...counts, ran: true };
}

/** The Records page's last-run line: when, how many purged, failed (tried again later) and skipped, files waiting. */
export type LastPurgeRun = {
  finishedAt: Date;
  applicationsPurged: number;
  applicationsFailed: number;
  applicationsSkipped: number;
  filesPending: number;
};

/** For `getRecordsPage` (inside its `withAccess` transaction). */
export async function lastPurgeRunTx(tx: Tx): Promise<{ lastRun: LastPurgeRun | null; filesPending: number; retryDays: number }> {
  const run: PurgeRunRow | null = await lastRunTx(tx);
  return {
    lastRun: run
      ? {
          finishedAt: run.finishedAt,
          applicationsPurged: run.applicationsPurged,
          applicationsFailed: run.applicationsFailed,
          applicationsSkipped: run.applicationsSkipped,
          filesPending: run.filesPending,
        }
      : null,
    filesPending: await pendingStorageDeletionsTx(tx),
    retryDays: PURGE_RETRY_DAYS,
  };
}
