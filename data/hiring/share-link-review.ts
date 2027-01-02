// What the holder of a share link can open: the link, its viewers, the candidates and their documents.

import { and, asc, eq, isNull, not, sql } from "drizzle-orm";
import { isQuestionnaireFileSql } from "./questionnaire-file";
import { v7 as uuidv7 } from "uuid";
import type { DocumentMediaType } from "@/data/core/document-types";
import { hashLinkToken } from "@/data/core/review-session";
import { document, person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { formAnswersTx } from "./form-answers";
import { acceptsCandidates, type RoleStatus } from "./model";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";
import { uuid } from "./share-link-input";

/** A link is alive while it is not revoked and its role is Open or On hold (INV-2). */
export function linkIsAlive(link: { revokedAt: Date | null; roleStatus: RoleStatus }): boolean {
  return link.revokedAt === null && acceptsCandidates(link.roleStatus);
}

// ---- Link holders (through withLinkAccess) ----

export type LinkState = { id: string; roleId: string; roleTitle: string; alive: boolean };

/**
 * The link and its role as stored now, or null when unknown. `lock` takes
 * `FOR SHARE` on the link row (write paths, T17: a revoke waits, or the
 * write sees the revoke).
 */
export async function linkStateTx(tx: Tx, linkId: string, opts: { lock?: boolean } = {}): Promise<LinkState | null> {
  if (!uuid.safeParse(linkId).success) return null;
  const query = tx
    .select({
      id: schema.shareLink.id,
      roleId: schema.shareLink.roleId,
      revokedAt: schema.shareLink.revokedAt,
      roleTitle: schema.role.title,
      roleStatus: schema.role.status,
    })
    .from(schema.shareLink)
    .innerJoin(schema.role, eq(schema.role.id, schema.shareLink.roleId))
    .where(eq(schema.shareLink.id, linkId));
  const [row] = opts.lock ? await query.for("share", { of: schema.shareLink }) : await query;
  if (!row) return null;
  return { id: row.id, roleId: row.roleId, roleTitle: row.roleTitle, alive: linkIsAlive(row) };
}

/** AD-24: the link a token names (by its SHA-256), alive or not; null when no link has it. */
export async function resolveTokenTx(tx: Tx, token: string): Promise<LinkState | null> {
  const hash = await hashLinkToken(token);
  const [row] = await tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.tokenHash, hash));
  return row ? linkStateTx(tx, row.id) : null;
}

/** True when the viewer row exists on this link (no write). */
export async function viewerOnLinkTx(tx: Tx, linkId: string, viewerId: string): Promise<boolean> {
  if (!uuid.safeParse(viewerId).success) return false;
  const [row] = await tx
    .select({ id: schema.shareLinkViewer.id })
    .from(schema.shareLinkViewer)
    .where(and(eq(schema.shareLinkViewer.id, viewerId), eq(schema.shareLinkViewer.shareLinkId, linkId)));
  return Boolean(row);
}

/** True when the document exists and was removed (AD-27 refusal rule `removed`). */
export async function documentRemovedTx(tx: Tx, documentId: string): Promise<boolean> {
  if (!uuid.safeParse(documentId).success) return false;
  const [row] = await tx.select({ removedAt: document.removedAt }).from(document).where(eq(document.id, documentId));
  return Boolean(row?.removedAt);
}

/** E03-REQ-26: a new viewer on the link (the name step). */
export async function addViewerTx(tx: Tx, linkId: string, name: string): Promise<string> {
  const id = uuidv7();
  const now = new Date();
  await tx.insert(schema.shareLinkViewer).values({ id, shareLinkId: linkId, name, firstSeenAt: now, lastSeenAt: now });
  return id;
}

/** E03-REQ-24: marks the viewer's last open. False when the viewer is not on this link. */
export async function touchViewerTx(tx: Tx, linkId: string, viewerId: string): Promise<boolean> {
  if (!uuid.safeParse(viewerId).success) return false;
  const rows = await tx
    .update(schema.shareLinkViewer)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(schema.shareLinkViewer.id, viewerId), eq(schema.shareLinkViewer.shareLinkId, linkId)))
    .returning({ id: schema.shareLinkViewer.id });
  return rows.length === 1;
}

/** E03-REQ-28: the application is picked on the link and has no Declined or Withdrew outcome (Hired stays). */
export async function applicationOnLinkTx(tx: Tx, linkId: string, applicationId: string): Promise<boolean> {
  if (!uuid.safeParse(applicationId).success) return false;
  const [row] = await tx
    .select({ id: schema.application.id })
    .from(schema.shareLinkApplication)
    .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
    .where(and(eq(schema.shareLinkApplication.shareLinkId, linkId), eq(schema.shareLinkApplication.applicationId, applicationId), shownOutcome()))
    .limit(1);
  return Boolean(row);
}

/**
 * Declined and Withdrew applications drop off every link (E03-REQ-28), and so
 * do archived people's (E06-REQ-28) until they are unarchived.
 */
export function shownOutcome() {
  return sql`((${schema.application.outcome} is null or ${schema.application.outcome} not in ('declined', 'withdrew')) and ${notArchivedSql})`;
}

/**
 * The files a link shows, for a query joining `document`, `application_document` and `application`: the list and
 * opening one file share it. Never a questionnaire (step answers aren't shown) or a new-hire upload; once Hired,
 * nothing added after the decision. A replaced file keeps the old upload time, so its history entry says when it came.
 * shortcut: an upload superseded on a reopened new-hire task loses its task link; revisit if Hired stops being final.
 */
const shownFile = and(
  isNull(document.removedAt),
  not(isQuestionnaireFileSql),
  sql`not exists (select 1 from ${schema.onboardingTask} t where t.document_id = ${document.id})`,
  sql`(${schema.application.outcome} is distinct from 'hired' or greatest(${document.uploadedAt},
    (select max(h.occurred_at) from ${schema.applicationHistory} h where h.application_id = ${schema.application.id}
      and h.kind = 'document_added' and h.subject_id = ${document.id})) <= ${schema.application.decidedAt})`,
);

/** E03-REQ-27: the list page. Exactly these keys; nothing else about a candidate. */
export type ReviewList = { roleTitle: string; candidates: { applicationId: string; name: string }[] };

export async function reviewPageTx(tx: Tx, link: LinkState): Promise<ReviewList> {
  const rows = await tx
    .select({ applicationId: schema.application.id, name: person.name })
    .from(schema.shareLinkApplication)
    .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.shareLinkApplication.shareLinkId, link.id), shownOutcome()))
    .orderBy(asc(person.name), asc(schema.application.id));
  return { roleTitle: link.roleTitle, candidates: rows.map((r) => ({ applicationId: r.applicationId, name: r.name })) };
}

export type ReviewDocument = { id: string; fileName: string; mediaType: DocumentMediaType; sizeBytes: number };
/** A question that asked for videos, with the links given (hiring manager, 2027-01-01). */
export type ReviewVideos = { questionId: string; label: string; videos: { url: string; note: string }[] };
export type ReviewWriteup = { summary: string; strengths: string; concerns: string; questions: string };

/** E03-REQ-27: one candidate page. Exactly these keys: never email, phone, notes, rating, stage, outcome, history or answers in words. */
export type ReviewCandidate = {
  roleTitle: string;
  applicationId: string;
  name: string;
  writeup: ReviewWriteup | null;
  videos: ReviewVideos[];
  documents: ReviewDocument[];
};

/** Null when the application is not shown on the link (call `applicationOnLinkTx` first; this re-checks). */
export async function reviewCandidateTx(tx: Tx, link: LinkState, applicationId: string): Promise<ReviewCandidate | null> {
  if (!(await applicationOnLinkTx(tx, link.id, applicationId))) return null;
  const [app] = await tx
    .select({ applicationId: schema.application.id, name: person.name })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const [w] = await tx
    .select({
      summary: schema.candidateWriteup.summary,
      strengths: schema.candidateWriteup.strengths,
      concerns: schema.candidateWriteup.concerns,
      questions: schema.candidateWriteup.questions,
    })
    .from(schema.candidateWriteup)
    .where(eq(schema.candidateWriteup.applicationId, applicationId));
  // Of the form answers, only the video links: answers in words stay with the staff.
  const answers = (await formAnswersTx(tx, applicationId)) ?? [];
  const videos = answers.flatMap((a) => (a.videos?.length ? [{ questionId: a.questionId, label: a.label, videos: a.videos.map((v) => ({ url: v.url, note: v.note })) }] : []));
  const documents = await tx
    .select({ id: document.id, fileName: document.fileName, mediaType: document.mediaType, sizeBytes: document.sizeBytes })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationDocument.applicationId))
    .where(and(eq(schema.applicationDocument.applicationId, applicationId), shownFile))
    .orderBy(asc(document.uploadedAt), asc(document.id));
  return {
    roleTitle: link.roleTitle,
    applicationId: app.applicationId,
    name: app.name,
    writeup: w ? { summary: w.summary, strengths: w.strengths, concerns: w.concerns, questions: w.questions } : null,
    videos,
    documents: documents.map((d) => ({ id: d.id, fileName: d.fileName, mediaType: d.mediaType, sizeBytes: d.sizeBytes })),
  };
}

/** E03-REQ-29, 30: a file the link shows, of an application on it; else null. */
export async function reviewDocumentTx(
  tx: Tx,
  linkId: string,
  documentId: string,
): Promise<{ documentId: string; applicationId: string; mediaType: DocumentMediaType } | null> {
  if (!uuid.safeParse(documentId).success) return null;
  const [row] = await tx
    .select({ documentId: document.id, applicationId: schema.applicationDocument.applicationId, mediaType: document.mediaType })
    .from(document)
    .innerJoin(schema.applicationDocument, eq(schema.applicationDocument.documentId, document.id))
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationDocument.applicationId))
    .where(and(eq(document.id, documentId), shownFile));
  if (!row) return null;
  return (await applicationOnLinkTx(tx, linkId, row.applicationId)) ? row : null;
}
