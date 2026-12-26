// The 5-minute links that open a stored document, for staff and for share link holders.

import { can } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import * as z from "zod";
import { contentTypeFor, type DocumentMediaType } from "@/data/core/document-types";
import { dispositions, isReviewClaims, signFileLink, verifyFileLink, type Disposition, type ReviewFileLinkClaims } from "@/data/core/file-link";
import { recordAuditEvent } from "@/data/core/audit";
import { documentRemovedTx, linkStateTx, reviewDocumentTx, viewerOnLinkTx } from "@/data/hiring/share-link-review";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { documentForLinkTx, documentIdSchema } from "@/data/hiring/documents";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { withAccess, withLinkAccess, type Actor, type LinkActor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { DOCUMENT_NOT_FOUND } from "./documents";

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
    if (!holder?.active || !can(holder, "candidate.view")) return { ok: false, status: 403, message: "This link isn't valid." };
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
