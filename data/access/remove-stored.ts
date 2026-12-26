import { errorFields } from "@/data/core/log";
import { storageDeletedTx, storageDeleteFailedTx } from "@/data/hiring/storage-deletions";
import { storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";

/**
 * Deletes stored objects that no row came to hold, or that a delete queued. A failure stays queued for the daily purge.
 * `event` is the caller's log name for a failure: the log holds the error's kind only, never a key or a file name.
 */
export async function removeStored(keys: string[], event: string) {
  if (keys.length === 0) return;
  await getDb().insert(storageDeletion).values(keys.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
  for (const key of keys) {
    try {
      await getFileStore().delete(key);
      await getDb().transaction((tx) => storageDeletedTx(tx, key));
    } catch (error) {
      const fields = errorFields(error);
      console.error(event, fields);
      await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error)).catch((inner) => console.error(event, errorFields(inner)));
    }
  }
}
