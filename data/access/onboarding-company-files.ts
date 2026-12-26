// The company files that template tasks hand to a new hire.

import { v7 as uuidv7 } from "uuid";
import { checkDocumentFile, contentTypeFor, type DocumentMediaType } from "@/data/core/document-types";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { addCompanyFileTx, companyFileKeyFor, companyFileForOpenTx, discardCompanyFileTx } from "@/data/hiring/company-files";
import { getDb } from "@/data/platform/db";
import { getFileStore, type FileStore } from "@/data/platform/files";
import { withAccess, assertAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { PERMISSION } from "./onboarding-templates";

const STORAGE_FAILED = "Upload failed. File storage didn't accept the file, so nothing was saved. Try again in a few minutes.";

export type StoredCompanyFile = { id: string; fileName: string; mediaType: DocumentMediaType; byteSize: number };

/** The upload route's permission check, before it reads the body, so a refused request is recorded unread. */
export async function checkCompanyFileAccess(actor: Actor | null): Promise<ActionResult<never> | null> {
  return permissionFirst<never>(actor, PERMISSION, "onboarding.company_file.added", { type: "company_file" });
}

/**
 * E08-REQ-18: stores a file for a template task with the document rules of
 * `data/core/document-types.ts` (types and the 25 MB limit). It is a company
 * file, not an applicant document. Order: permission → validate → store → one
 * transaction (row + `onboarding.company_file.added` with the media type and
 * size, never the name). A failed transaction deletes the stored object.
 */
export async function addCompanyFile(actor: Actor | null, file: { name: string; bytes: Uint8Array }): Promise<ActionResult<StoredCompanyFile>> {
  const refused = await checkCompanyFileAccess(actor);
  if (refused) return refused;
  const check = checkDocumentFile(file.name, file.bytes.byteLength, file.bytes);
  if (!check.ok) return fail("file_refused", check.message, { file: check.message }, { reason: check.reason });

  const id = uuidv7();
  const storageKey = companyFileKeyFor(id);
  let store: FileStore;
  try {
    store = getFileStore();
    await store.put(storageKey, file.bytes, { contentType: contentTypeFor(check.mediaType), size: file.bytes.byteLength });
  } catch (error) {
    console.error("onboarding.company_file.store_failed", errorFields(error));
    return fail("storage_failed", STORAGE_FAILED);
  }
  const stored: StoredCompanyFile = { id, fileName: check.fileName, mediaType: check.mediaType, byteSize: file.bytes.byteLength };
  try {
    await withAccess(
      actor,
      {
        permission: PERMISSION,
        action: "onboarding.company_file.added",
        record: { type: "company_file", id },
        details: { mediaType: stored.mediaType, sizeBytes: stored.byteSize },
      },
      async (tx, a) => {
        await addCompanyFileTx(tx, a.userId, { id, storageKey, fileName: stored.fileName, mediaType: stored.mediaType, byteSize: stored.byteSize });
        return stored;
      },
    );
    return ok(stored);
  } catch (error) {
    try {
      await store.delete(storageKey);
    } catch (deleteError) {
      console.error("onboarding.company_file.orphan_delete_failed", errorFields(deleteError));
    }
    return hiringResult(error);
  }
}

/**
 * Lets go of a file uploaded for a task dialog that did not attach it. Needs `onboarding.manage`; a file a task uses
 * is left alone. No event: the upload recorded `onboarding.company_file.added`, and nothing readable changes.
 */
export async function discardCompanyFile(actor: Actor | null, fileId: string): Promise<ActionResult<{ discarded: true }>> {
  const refused = await permissionFirst<{ discarded: true }>(actor, PERMISSION, "onboarding.company_file.discarded", { type: "company_file", id: fileId });
  if (refused) return refused;
  try {
    await getDb().transaction((tx) => discardCompanyFileTx(tx, fileId));
    return ok({ discarded: true });
  } catch (error) {
    return hiringResult(error);
  }
}

/** A company file's bytes for staff who manage onboarding (the template editor's file link). Null when unknown or removed. */
export async function openCompanyFile(actor: Actor | null, fileId: string): Promise<{ body: ReadableStream<Uint8Array>; fileName: string; contentType: string; size: number } | null> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.company_file.opened", record: { type: "company_file", id: fileId } });
  const row = await getDb().transaction((tx) => companyFileForOpenTx(tx, fileId));
  if (!row) return null;
  try {
    const stored = await getFileStore().get(row.storageKey);
    return stored ? { body: stored.body, fileName: row.fileName, contentType: row.mediaType, size: stored.size } : null;
  } catch (error) {
    console.error("onboarding.company_file.open_failed", errorFields(error));
    return null;
  }
}
