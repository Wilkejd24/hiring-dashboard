import { v7 as uuidv7 } from "uuid";
import { contentTypeFor, type DocumentMediaType } from "@/data/core/document-types";
import { errorFields } from "@/data/core/log";
import { storageKeyFor, type StoredFile } from "@/data/hiring/documents";
import { getFileStore, type FileStore } from "@/data/platform/files";

/**
 * Files from someone not signed in (the application form, an applicant's
 * step): checked in memory first, stored privately before the transaction
 * that attaches them, and deleted again whenever that transaction does not
 * keep them (Epic 2 rule). Nothing here logs a file name.
 */

export type CheckedUpload = { fileName: string; mediaType: DocumentMediaType; bytes: Uint8Array };

const toHex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The caller's own log event names (E04-REQ-40: the event and the error's kind only, never a file name or key). */
export type StoredFileEvents = { storeFailed: string; deleteFailed: string };

/** Deletes stored objects, best effort (a failure is logged under the caller's `event`, without the key's file). */
export async function deleteStored(store: FileStore, keys: string[], event: string): Promise<void> {
  for (const key of keys) {
    try {
      await store.delete(key);
    } catch (error) {
      console.error(event, errorFields(error));
    }
  }
}

/**
 * Stores each file under a new document id. On any storage failure the
 * files already stored are deleted and null is returned (nothing kept); both
 * failures are logged under the caller's events (the application form's
 * `intake.*`, an applicant step's `candidate_step.*`).
 */
export async function storeUploads<T extends CheckedUpload>(
  files: T[],
  events: StoredFileEvents,
): Promise<{ store: FileStore; stored: (StoredFile & { upload: T })[] } | null> {
  const stored: (StoredFile & { upload: T })[] = [];
  let store: FileStore | null = null;
  try {
    store = getFileStore();
    for (const file of files) {
      const documentId = uuidv7();
      const storageKey = storageKeyFor(documentId);
      const sha256 = toHex(await crypto.subtle.digest("SHA-256", file.bytes as Uint8Array<ArrayBuffer>));
      await store.put(storageKey, file.bytes, { contentType: contentTypeFor(file.mediaType), size: file.bytes.byteLength });
      stored.push({ documentId, storageKey, fileName: file.fileName, mediaType: file.mediaType, sizeBytes: file.bytes.byteLength, sha256, upload: file });
    }
    return { store, stored };
  } catch (error) {
    console.error(events.storeFailed, errorFields(error));
    if (store) await deleteStored(store, stored.map((s) => s.storageKey), events.deleteFailed);
    return null;
  }
}

/** The stored file without the upload it came from (what the transaction attaches). */
export function asStoredFile<T extends CheckedUpload>(s: StoredFile & { upload: T }): StoredFile {
  return { documentId: s.documentId, storageKey: s.storageKey, fileName: s.fileName, mediaType: s.mediaType, sizeBytes: s.sizeBytes, sha256: s.sha256 };
}
