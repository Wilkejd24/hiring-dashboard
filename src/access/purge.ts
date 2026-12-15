import { v7 as uuidv7 } from "uuid";
import { errorFields } from "@/src/core/log";
import {
  claimStorageDeletionsTx,
  dueForPurgeTx,
  endedEmptyRolesWithLinksTx,
  lastRunTx,
  pendingStorageDeletionsTx,
  pruneApplicantLinksTx,
  purgeApplicationTx,
  purgeEndedRoleShareLinksTx,
  saveRunTx,
  storageDeletedTx,
  storageDeleteFailedTx,
  type PurgeRunCounts,
  type PurgeRunRow,
} from "@/src/hiring/purge";
import { PURGE_STARTS_ON } from "@/src/hiring/retention";
import { getDb, type Tx } from "@/src/platform/db";
import { getFileStore } from "@/src/platform/files";
import { RETENTION_JOB_ACTOR, recordSystemEvent } from "./index";

/**
 * The daily purge as the `system` actor (story 6.7, E06-REQ-11..15a, INV-6,
 * INV-9, AD-8). `/internal/purge` runs it once a day from the Worker's cron.
 *
 * 1. Nothing at all before `PURGE_STARTS_ON`.
 * 2. Selects due, unheld applications (story 6.6's clock), then purges each
 *    in its own transaction, which re-checks due and held under lock and
 *    writes one `record.purged` event (ids and per-table counts) beside the
 *    deletes. One failing application never stops the others.
 * 3. Deletes the share links (and viewer names) of Filled or Closed roles
 *    with no application and no hold (`share_link.purged`, ids and counts).
 * 4. Prunes applicant links that can never work again (`applicant_link.pruned`, a count).
 * 5. Deletes queued stored files through the file store, after the deletes
 *    committed; a failure stays queued for the next run (E06-REQ-15a).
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

export type PurgeOptions = {
  /** Test seam: runs after the due applications are selected, before any is purged. */
  afterSelect?: (applicationIds: string[]) => Promise<void>;
};

async function deleteStoredFiles(counts: PurgeRunCounts): Promise<void> {
  const keys = await getDb().transaction((tx) => claimStorageDeletionsTx(tx));
  const store = getFileStore();
  for (const key of keys) {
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
  }
}

/** Runs the daily purge at `now`. */
export async function runDailyPurge(now: Date = new Date(), options: PurgeOptions = {}): Promise<PurgeRun> {
  const counts = zero();
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return { ...counts, ran: false };
  const startedAt = new Date();

  let due: string[] = [];
  try {
    due = (await getDb().transaction((tx) => dueForPurgeTx(tx, now))).map((d) => d.applicationId);
  } catch (error) {
    console.error("purge.failed", { where: "select", ...errorFields(error) });
  }
  if (options.afterSelect) await options.afterSelect(due);

  for (const applicationId of due) {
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
        continue;
      }
      counts.applicationsPurged += 1;
      if (purged.personPurged) counts.peoplePurged += 1;
      counts.documentsPurged += purged.rows.document ?? 0;
      counts.shareLinksPurged += purged.rows.share_link ?? 0;
    } catch (error) {
      counts.applicationsFailed += 1;
      console.error("purge.failed", { where: "application", ...errorFields(error) });
    }
  }

  try {
    const roles = await getDb().transaction((tx) => endedEmptyRolesWithLinksTx(tx, now));
    for (const roleId of roles) {
      const deleted = await getDb().transaction(async (tx) => {
        const result = await purgeEndedRoleShareLinksTx(tx, roleId);
        const links = result.rows.share_link ?? 0;
        if (links > 0) {
          await recordSystemEvent(tx, RETENTION_JOB_ACTOR, { action: "share_link.purged", record: { type: "role", id: roleId }, details: { roleId, rows: result.rows } });
        }
        return links;
      });
      counts.shareLinksPurged += deleted;
    }
  } catch (error) {
    console.error("purge.failed", { where: "share_links", ...errorFields(error) });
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
    await deleteStoredFiles(counts);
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

/** The Records page's last-run line: when, how many purged, files waiting. */
export type LastPurgeRun = { finishedAt: Date; applicationsPurged: number; filesPending: number };

/** For `getRecordsPage` (inside its `withAccess` transaction). */
export async function lastPurgeRunTx(tx: Tx): Promise<{ lastRun: LastPurgeRun | null; filesPending: number }> {
  const run: PurgeRunRow | null = await lastRunTx(tx);
  return {
    lastRun: run ? { finishedAt: run.finishedAt, applicationsPurged: run.applicationsPurged, filesPending: run.filesPending } : null,
    filesPending: await pendingStorageDeletionsTx(tx),
  };
}
