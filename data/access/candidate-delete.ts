// Deletes a candidate permanently, with their stored files.

import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { deletePersonTx, type PersonDeleted } from "@/data/hiring/archive";
import { storageDeletedTx, storageDeleteFailedTx } from "@/data/hiring/storage-deletions";
import { errorFields } from "@/data/core/log";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { withAccess, type Actor } from "./index";
import { deleteGoogleEventsAfterCommit } from "./interviews";
import { hiringResult, permissionFirst } from "./roles";
import { invalid, APPLICATION_NOT_FOUND } from "./candidate-refusals";

export type CandidateDeleted = { applicationCount: number; filesDeleted: number; filesPending: number };

const deleteSchema = z.object({ confirmName: z.string().max(500).default("") });

/**
 * Deletes queued stored files right after the delete committed; a failure
 * stays in `storage_deletion` for the daily purge to retry (E06-REQ-15a).
 * Logs the error's kind and code only.
 */
export async function deleteStoredFilesNow(keys: string[]): Promise<number> {
  let deleted = 0;
  for (const key of keys) {
    try {
      await getFileStore().delete(key);
      await getDb().transaction((tx) => storageDeletedTx(tx, key));
      deleted += 1;
    } catch (error) {
      const fields = errorFields(error);
      console.error("candidate.file_delete_failed", fields);
      try {
        await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error));
      } catch (inner) {
        console.error("candidate.file_delete_failed", errorFields(inner));
      }
    }
  }
  return deleted;
}

/**
 * Story 6.11 part 2 (E06-REQ-34..37): deletes the candidate an application
 * belongs to permanently: the person, every application with everything
 * stored for it, their documents and stored files. Needs `candidate.delete`
 * (admin only); others are refused and the refusal recorded. `confirmName`
 * must be the person's name. Refused (and recorded, rule `legal_hold`) while
 * a legal hold covers the person or any of their roles. One
 * `candidate.deleted` event on the person with counts per table only, never
 * the name or email; earlier events stay. Stored files are deleted right
 * after the commit; any that fail stay queued for the daily purge.
 */
export async function deleteCandidate(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<CandidateDeleted>> {
  const refused = await permissionFirst<CandidateDeleted>(actor, "candidate.delete", "candidate.deleted", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = deleteSchema.safeParse(input ?? {});
  if (!parsed.success) return invalid(parsed.error);
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const deleted = await withAccess<PersonDeleted | null>(
      actor,
      {
        permission: "candidate.delete",
        action: "candidate.deleted",
        record: { type: "person", id: (d) => d.personId },
        details: (d) => ({ applicationCount: d.applicationCount, rows: d.rows, filesQueued: d.filesQueued }),
      },
      (tx) => deletePersonTx(tx, applicationId, parsed.data.confirmName),
    );
    if (!deleted) return fail("not_found", APPLICATION_NOT_FOUND);
    const filesDeleted = await deleteStoredFilesNow(deleted.storageKeys);
    // Epic 14 (E14-REQ-19): interviews still to come are taken off the connected calendar after the commit; a failure is logged only.
    await deleteGoogleEventsAfterCommit(deleted.googleEventIds);
    return ok({ applicationCount: deleted.applicationCount, filesDeleted, filesPending: deleted.storageKeys.length - filesDeleted });
  } catch (error) {
    return hiringResult(error);
  }
}
