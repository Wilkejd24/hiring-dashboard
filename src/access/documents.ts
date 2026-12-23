import { can } from "@/src/identity/permissions";
import { getActorStateTx } from "@/src/identity/users";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { checkDocumentFile, contentTypeFor, type DocumentMediaType } from "@/src/core/document-types";
import { dispositions, isReviewClaims, signFileLink, verifyFileLink, type Disposition, type ReviewFileLinkClaims } from "@/src/core/file-link";
import { recordAuditEvent } from "@/src/core/audit";
import { documentRemovedTx, linkStateTx, reviewDocumentTx, viewerOnLinkTx } from "@/src/hiring/share-links";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { applicationIdSchema } from "@/src/hiring/candidates";
import {
  attachDocumentTx,
  documentForLinkTx,
  documentIdSchema,
  listDocumentsTx,
  removeDocumentTx,
  replaceDocumentTx,
  storageKeyFor,
  type AttachedDocument,
  type DocumentListItem,
  type ReplacedDocument,
} from "@/src/hiring/documents";
import { eraseDocumentTx, listRemovedDocumentsTx, type ErasedDocument, type RemovedDocument } from "@/src/hiring/erase";
import { getDb } from "@/src/platform/db";
import { getFileStore, type FileStore } from "@/src/platform/files";
import { assertAccess, withAccess, withLinkAccess, type Actor, type LinkActor } from "./index";
import { APPLICATION_NOT_FOUND, deleteStoredFilesNow } from "./candidates";
import { hiringResult, permissionFirst } from "./roles";
import { errorFields } from "@/src/core/log";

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

const dispositionSchema = z.enum(dispositions);

export type DocumentLink = { url: string; expiresAt: Date };

/**
 * E02-REQ-18, 19, AD-16: a 5-minute `/files/<token>` link, issued only after
 * the `candidate.view` check, in the same transaction as the
 * `document.previewed` (inline) or `document.downloaded` (attachment) event.
 * Removed or unknown documents get no link and no event.
 */
export async function issueDocumentLink(
  actor: Actor | null,
  documentId: string,
  disposition: unknown,
  now: Date = new Date(),
): Promise<ActionResult<DocumentLink>> {
  const disp = dispositionSchema.safeParse(disposition);
  const action = disp.success && disp.data === "inline" ? "document.previewed" : "document.downloaded";
  const refused = await permissionFirst<DocumentLink>(actor, "candidate.view", action, { type: "document", id: documentId });
  if (refused) return refused;
  if (!disp.success) return fail("invalid_input", "Choose preview or download.");
  if (!documentIdSchema.safeParse(documentId).success) return fail("not_found", DOCUMENT_NOT_FOUND);
  try {
    const link = await withAccess<(DocumentLink & { applicationId: string; personId: string; mediaType: DocumentMediaType }) | null>(
      actor,
      {
        permission: "candidate.view",
        action,
        record: { type: "document", id: documentId },
        details: (l) => ({ applicationId: l.applicationId, personId: l.personId, mediaType: l.mediaType, disposition: disp.data }),
      },
      async (tx, a) => {
        const doc = await documentForLinkTx(tx, documentId);
        if (!doc || doc.removed) return null;
        // Signing inside the transaction: a missing secret rolls the event back (fails closed).
        const { token, expiresAt } = await signFileLink({ d: doc.id, disp: disp.data, u: a.userId }, now);
        return { url: `/files/${token}`, expiresAt, applicationId: doc.applicationId, personId: doc.personId, mediaType: doc.mediaType };
      },
    );
    return link ? ok({ url: link.url, expiresAt: link.expiresAt }) : fail("not_found", DOCUMENT_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E03-REQ-29, 30, AD-27: a link holder's 5-minute file link for a document
 * of a candidate shown on the share link, through `withLinkAccess`, with
 * `document.previewed` or `document.downloaded` (link and viewer ids). A
 * removed document, or one not on the link, is refused (`not_on_link`) and
 * gets no link. The claims carry the link and viewer (`{d, disp, exp, l, v}`),
 * so opening re-checks the link. A dead link throws LinkDeadError.
 */
export async function issueReviewDocumentLink(
  actor: LinkActor | null,
  rawDocumentId: unknown,
  disposition: unknown,
  now: Date = new Date(),
): Promise<ActionResult<DocumentLink>> {
  const disp = dispositionSchema.safeParse(disposition);
  if (!disp.success) return fail("invalid_input", "Choose preview or download.");
  // An id from an action argument: a UUID (lowercased) or not found, with no event.
  if (typeof rawDocumentId !== "string" || !documentIdSchema.safeParse(rawDocumentId).success) return fail("not_found", DOCUMENT_NOT_FOUND);
  const documentId = rawDocumentId.toLowerCase();
  const action = disp.data === "inline" ? "document.previewed" : "document.downloaded";
  const link = await withLinkAccess<DocumentLink & { applicationId: string; mediaType: DocumentMediaType }>(
    actor,
    {
      action,
      record: { type: "document", id: documentId },
      details: (l) => ({ applicationId: l.applicationId, mediaType: l.mediaType, disposition: disp.data }),
    },
    async (tx, shareLink) => {
      const doc = await reviewDocumentTx(tx, shareLink.id, documentId);
      if (!doc || !actor) return null;
      const { token, expiresAt } = await signFileLink({ d: doc.documentId, disp: disp.data, l: shareLink.id, v: actor.viewerId }, now);
      return { url: `/files/${token}`, expiresAt, applicationId: doc.applicationId, mediaType: doc.mediaType };
    },
  );
  return link ? ok({ url: link.url, expiresAt: link.expiresAt }) : fail("not_found", DOCUMENT_NOT_FOUND);
}

/** E03-REQ-22: what a dead link's file link answers. */
export const REVIEW_FILE_DEAD = "This link no longer works. Ask the hiring manager for a new one.";

/**
 * AD-27: re-checks a link holder's file link before streaming: the share
 * link alive, the viewer on it, the application still shown and the document
 * not removed. A refusal writes a `refused` event with the link and viewer ids
 * and rule `link_dead`, `removed` or `not_on_link`.
 */
async function reviewFileAllowed(claims: ReviewFileLinkClaims): Promise<"ok" | "dead" | "removed" | "not_found"> {
  const db = getDb();
  const answer = await db.transaction(async (tx) => {
    const link = await linkStateTx(tx, claims.l);
    if (!link?.alive || !(await viewerOnLinkTx(tx, link.id, claims.v))) return "dead" as const;
    if (await reviewDocumentTx(tx, link.id, claims.d)) return "ok" as const;
    return (await documentRemovedTx(tx, claims.d)) ? ("removed" as const) : ("not_found" as const);
  });
  if (answer !== "ok") {
    await recordAuditEvent(db, {
      actorUserId: null,
      action: claims.disp === "inline" ? "document.previewed" : "document.downloaded",
      outcome: "refused",
      recordType: "document",
      recordId: claims.d,
      details: { actor: "link", shareLinkId: claims.l, viewerId: claims.v, rule: answer === "dead" ? "link_dead" : answer === "removed" ? "removed" : "not_on_link" },
    });
  }
  return answer;
}

export type OpenedFile =
  | {
      ok: true;
      body: ReadableStream<Uint8Array>;
      size: number;
      mediaType: DocumentMediaType;
      contentType: string;
      fileName: string;
      disposition: Disposition;
    }
  | { ok: false; status: 403 | 404 | 410; message: string };

/**
 * Serves a `/files/<token>` link (AD-16). The holder needs no session for the
 * link's 5 minutes: the access was recorded when the link was issued.
 * Refused: a bad signature (403), an expired link (410), a removed or unknown
 * document or a missing object (404).
 */
export async function openDocumentLink(token: string, now: Date = new Date()): Promise<OpenedFile> {
  const checked = await verifyFileLink(token, now);
  if (!checked.ok) {
    return checked.reason === "expired"
      ? { ok: false, status: 410, message: "This link has expired. Select Download on the profile again." }
      : { ok: false, status: 403, message: "This link isn't valid." };
  }
  if (isReviewClaims(checked.claims)) {
    const allowed = await reviewFileAllowed(checked.claims);
    if (allowed === "dead") return { ok: false, status: 410, message: REVIEW_FILE_DEAD };
    if (allowed !== "ok") return { ok: false, status: 404, message: DOCUMENT_NOT_FOUND };
  }
  // A staff link stops working as soon as its holder loses access (story 19.1). Checked before the document is looked up.
  if (!isReviewClaims(checked.claims)) {
    const userId = checked.claims.u;
    const holder = await getDb().transaction((tx) => getActorStateTx(tx, userId));
    if (!holder?.active || !can(holder.appRole, "candidate.view")) return { ok: false, status: 403, message: "This link isn't valid." };
  }
  const doc = await getDb().transaction((tx) => documentForLinkTx(tx, checked.claims.d));
  if (!doc || doc.removed) return { ok: false, status: 404, message: DOCUMENT_NOT_FOUND };
  const stored = await getFileStore().get(doc.storageKey);
  if (!stored) return { ok: false, status: 404, message: DOCUMENT_NOT_FOUND };
  return {
    ok: true,
    body: stored.body,
    size: stored.size,
    mediaType: doc.mediaType,
    contentType: contentTypeFor(doc.mediaType),
    fileName: doc.fileName,
    disposition: checked.claims.disp,
  };
}
