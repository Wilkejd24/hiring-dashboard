import { v7 as uuidv7 } from "uuid";
import { checkDocumentFile, contentTypeFor, type DocumentMediaType } from "@/data/core/document-types";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import {
  attachDocumentTx,
  documentIdSchema,
  listDocumentsTx,
  removeDocumentTx,
  replaceDocumentTx,
  storageKeyFor,
  type AttachedDocument,
  type DocumentListItem,
  type ReplacedDocument,
} from "@/data/hiring/documents";
import { eraseDocumentTx, listRemovedDocumentsTx, type ErasedDocument, type RemovedDocument } from "@/data/hiring/erase";
import { getDb } from "@/data/platform/db";
import { getFileStore, type FileStore } from "@/data/platform/files";
import { assertAccess, withAccess, type Actor } from "./index";
import { APPLICATION_NOT_FOUND, deleteStoredFilesNow } from "./candidates";
import { hiringResult, permissionFirst } from "./roles";
import { errorFields } from "@/data/core/log";

/**
 * Documents through the data access layer (E02-REQ-16..20, 53, 59..61, AD-4,
 * AD-16). Upload and removal need `document.manage`; listing and links need
 * `candidate.view`. Audit details hold only ids, enum values and counts,
 * never file names (AD-15). Files are reached only through `getFileStore()`.
 */

export type { DocumentListItem, RemovedDocument };

export const DOCUMENT_NOT_FOUND = "This document isn't available.";
export const REPLACE_GONE = "That document was already replaced or removed. Reload the page.";
/** E02-UX-43. */
export const STORAGE_FAILED_MESSAGE =
  "Upload failed. File storage didn't accept the files, so nothing was saved. Try again in a few minutes.";

export type UploadedDocument = {
  documentId: string;
  applicationId: string;
  fileName: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
};

const toHex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

function auditDetails(d: AttachedDocument) {
  return { applicationId: d.applicationId, personId: d.personId, mediaType: d.mediaType, sizeBytes: d.sizeBytes };
}

/**
 * E02-REQ-43, F-R4: the upload route's permission check, before it reads the
 * body, so a refused request is recorded whatever its size or form. The same
 * call `uploadDocument` makes (allowed records nothing).
 */
export async function checkUploadAccess(actor: Actor | null, applicationId: string): Promise<ActionResult<never> | null> {
  return permissionFirst<never>(actor, "document.manage", "document.uploaded", { type: "application", id: applicationId });
}

/**
 * E02-REQ-16, 17, 20, 59, 60: stores one file and attaches it to the
 * application. Order: permission → validate → store → one transaction
 * (document, link, history, `document.uploaded`). Storage refusing saves no
 * record; a missing application or a failed transaction deletes the stored
 * object (best effort).
 *
 * With `replaces`, the new file takes that document's place in the same
 * transaction (`document.replaced`, on the old document's id), so a refused or
 * failed upload leaves the old one as it was.
 */
export async function uploadDocument(
  actor: Actor | null,
  applicationId: string,
  file: { name: string; bytes: Uint8Array },
  replaces?: string,
): Promise<ActionResult<UploadedDocument>> {
  const action = replaces === undefined ? "document.uploaded" : "document.replaced";
  const refused = await permissionFirst<UploadedDocument>(actor, "document.manage", action, {
    type: "application",
    id: applicationId,
  });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (replaces !== undefined && !documentIdSchema.safeParse(replaces).success) return fail("not_found", REPLACE_GONE);
  const check = checkDocumentFile(file.name, file.bytes.byteLength, file.bytes);
  if (!check.ok) return fail("file_refused", check.message, { file: check.message }, { reason: check.reason });

  const documentId = uuidv7();
  const storageKey = storageKeyFor(documentId);
  const sha256 = toHex(await crypto.subtle.digest("SHA-256", file.bytes as Uint8Array<ArrayBuffer>));
  let store: FileStore;
  try {
    // Inside the try: a missing DOCUMENTS binding is a storage failure too (E02-REQ-59).
    store = getFileStore();
    await store.put(storageKey, file.bytes, { contentType: contentTypeFor(check.mediaType), size: file.bytes.byteLength });
  } catch (error) {
    console.error("document.store_failed", errorFields(error));
    return fail("storage_failed", STORAGE_FAILED_MESSAGE);
  }

  const cleanUp = async () => {
    try {
      await store.delete(storageKey);
    } catch (error) {
      console.error("document.orphan_delete_failed", errorFields(error));
    }
  };

  const stored = (actorUserId: string) => ({
    documentId,
    applicationId,
    storageKey,
    fileName: check.fileName,
    mediaType: check.mediaType,
    sizeBytes: file.bytes.byteLength,
    sha256,
    actorUserId,
  });
  try {
    const attached =
      replaces === undefined
        ? await withAccess<AttachedDocument | null>(
            actor,
            { permission: "document.manage", action, record: { type: "document", id: documentId }, details: auditDetails },
            (tx, a) => attachDocumentTx(tx, stored(a.userId)),
          )
        : await withAccess<ReplacedDocument | null>(
            actor,
            {
              permission: "document.manage",
              action,
              record: { type: "document", id: replaces },
              details: (d) => ({ ...auditDetails(d), replacedWithDocumentId: d.documentId }),
            },
            (tx, a) => replaceDocumentTx(tx, replaces, stored(a.userId)),
          );
    if (!attached) {
      await cleanUp();
      return replaces === undefined ? fail("not_found", APPLICATION_NOT_FOUND) : fail("not_found", REPLACE_GONE);
    }
    return ok({ documentId, applicationId, fileName: check.fileName, mediaType: check.mediaType, sizeBytes: attached.sizeBytes });
  } catch (error) {
    await cleanUp();
    return hiringResult(error);
  }
}

/** E02-REQ-53: hides a document from the profile and the count; keeps the row and the object. Event `document.removed`. */
export async function removeDocument(actor: Actor | null, documentId: string): Promise<ActionResult<{ documentId: string; applicationId: string }>> {
  const refused = await permissionFirst<{ documentId: string; applicationId: string }>(actor, "document.manage", "document.removed", {
    type: "document",
    id: documentId,
  });
  if (refused) return refused;
  if (!documentIdSchema.safeParse(documentId).success) return fail("not_found", DOCUMENT_NOT_FOUND);
  try {
    const removed = await withAccess<AttachedDocument | null>(
      actor,
      { permission: "document.manage", action: "document.removed", record: { type: "document", id: documentId }, details: auditDetails },
      (tx, a) => removeDocumentTx(tx, documentId, a.userId),
    );
    return removed ? ok({ documentId: removed.documentId, applicationId: removed.applicationId }) : fail("not_found", DOCUMENT_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * The profile's documents (not removed). Checks `candidate.view` and records
 * no event of its own: the profile's `application.viewed` covers the view
 * (INV-9; BMad HQ decision 2026-12-14). A refusal is recorded.
 */
export async function listDocuments(actor: Actor | null, applicationId: string): Promise<DocumentListItem[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => listDocumentsTx(tx, applicationId));
}

/** The removed and replaced files, for the people who may erase them. Records no event of its own (as `listDocuments`). */
export async function listRemovedDocuments(actor: Actor | null, applicationId: string): Promise<RemovedDocument[]> {
  await assertAccess(actor, { permission: "document.erase", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => listRemovedDocumentsTx(tx, applicationId));
}

/**
 * "Erase for good" (admins): deletes a removed document's row, text and name,
 * then its stored file (a failed delete stays queued for the daily purge).
 * Refused under a legal hold, on a document still on the profile, and on one a
 * message uses. Event `document.erased`, ids only.
 */
export async function eraseDocument(actor: Actor | null, documentId: string): Promise<ActionResult<{ applicationId: string }>> {
  const refused = await permissionFirst<{ applicationId: string }>(actor, "document.erase", "document.erased", { type: "document", id: documentId });
  if (refused) return refused;
  if (!documentIdSchema.safeParse(documentId).success) return fail("not_found", DOCUMENT_NOT_FOUND);
  try {
    const erased = await withAccess<ErasedDocument | null>(
      actor,
      {
        permission: "document.erase",
        action: "document.erased",
        record: { type: "document", id: documentId },
        details: (d) => ({ applicationId: d.applicationId, personId: d.personId }),
      },
      (tx, a) => eraseDocumentTx(tx, documentId, a.userId),
    );
    if (!erased) return fail("not_found", DOCUMENT_NOT_FOUND);
    await deleteStoredFilesNow(erased.storageKeys);
    return ok({ applicationId: erased.applicationId });
  } catch (error) {
    return hiringResult(error);
  }
}
