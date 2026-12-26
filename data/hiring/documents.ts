import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { document, documentText, type DocumentTextStatus } from "@/data/core/schema";
import type { DocumentMediaType } from "@/data/core/document-types";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import { insertPendingTextTx } from "./document-text";
import { roleIdSchema } from "./roles";
import { isQuestionnaireFileSql } from "./questionnaire-file";
import * as schema from "./schema";

/**
 * Document operations (E02-REQ-16..20, 53, 61). Each takes an open
 * transaction and checks no permission: callers reach them through
 * `data/access/documents.ts`. A document is a Core record owned by the
 * applicant (person) and linked to one application by `application_document`.
 * History rows carry the file name (history is purgeable); audit details never do (AD-15).
 */

export const documentIdSchema = applicationIdSchema;

export type DocumentListItem = {
  id: string;
  fileName: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
  uploadedAt: Date;
  /** Story 2.5: `pending` until text extraction finishes; null for a document with no text row. */
  textStatus: DocumentTextStatus | null;
  /** A completed questionnaire staff attached to a step: never taken for the resume. */
  questionnaire: boolean;
};

export type NewDocument = {
  documentId: string;
  applicationId: string;
  storageKey: string;
  fileName: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
  sha256: string;
  actorUserId: string | null;
};

/** A file already checked and stored under `storageKey`, to attach in a later transaction (public intake, a step). */
export type StoredFile = Omit<NewDocument, "applicationId" | "actorUserId">;

export type AttachedDocument = {
  documentId: string;
  applicationId: string;
  personId: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
};

/** The object key for a document: no names or emails in keys (AD-16). */
export function storageKeyFor(documentId: string): string {
  return `documents/${documentId}`;
}

/**
 * E02-REQ-16, 17: saves the document row, links it to the application and
 * writes the `document_added` history entry. Null when the application is unknown.
 */
export async function attachDocumentTx(tx: Tx, input: NewDocument): Promise<AttachedDocument | null> {
  if (!applicationIdSchema.safeParse(input.applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, input.applicationId))
    .for("share");
  if (!app) return null;
  const now = new Date();
  await tx.insert(document).values({
    id: input.documentId,
    personId: app.personId,
    storageKey: input.storageKey,
    fileName: input.fileName,
    mediaType: input.mediaType,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
    uploadedBy: input.actorUserId,
    uploadedAt: now,
  });
  await tx.insert(schema.applicationDocument).values({ documentId: input.documentId, applicationId: app.id });
  // Story 2.5: text extraction picks the document up after the upload answers.
  await insertPendingTextTx(tx, input.documentId, now);
  await appendHistoryTx(tx, {
    applicationId: app.id,
    actorUserId: input.actorUserId,
    kind: "document_added",
    toValue: input.fileName,
    subjectId: input.documentId,
  });
  return { documentId: input.documentId, applicationId: app.id, personId: app.personId, mediaType: input.mediaType, sizeBytes: input.sizeBytes };
}

/**
 * E02-REQ-53: hides a document from the profile. Sets `removed_at`; the row
 * and the stored object stay for E06. Null when unknown or already removed.
 */
export async function removeDocumentTx(tx: Tx, documentId: string, actorUserId: string | null): Promise<AttachedDocument | null> {
  if (!documentIdSchema.safeParse(documentId).success) return null;
  const [found] = await tx
    .select({
      id: document.id,
      personId: document.personId,
      fileName: document.fileName,
      mediaType: document.mediaType,
      sizeBytes: document.sizeBytes,
      applicationId: schema.applicationDocument.applicationId,
    })
    .from(document)
    .innerJoin(schema.applicationDocument, eq(schema.applicationDocument.documentId, document.id))
    .where(and(eq(document.id, documentId), isNull(document.removedAt)))
    .for("update", { of: document });
  if (!found) return null;
  await tx.update(document).set({ removedAt: new Date(), removedBy: actorUserId }).where(eq(document.id, documentId));
  await appendHistoryTx(tx, {
    applicationId: found.applicationId,
    actorUserId,
    kind: "document_removed",
    fromValue: found.fileName,
    subjectId: found.id,
  });
  return { documentId: found.id, applicationId: found.applicationId, personId: found.personId, mediaType: found.mediaType, sizeBytes: found.sizeBytes };
}

export type ReplacedDocument = AttachedDocument & { replacedDocumentId: string };

/**
 * Puts a stored, checked file in an existing document's place, in the caller's
 * transaction: the old one is removed as `removeDocumentTx` removes (row and
 * object stay for retention), the new one takes its upload time so it keeps its
 * place in every list (the resume stays first), and assessment results and
 * new-hire uploads that pointed at the old file now point at the new one. Sent
 * messages keep the old reference: they say what went out. One history entry.
 * Null when the old document isn't a current document of this application.
 */
export async function replaceDocumentTx(tx: Tx, oldDocumentId: string, input: NewDocument): Promise<ReplacedDocument | null> {
  if (!applicationIdSchema.safeParse(input.applicationId).success || !documentIdSchema.safeParse(oldDocumentId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, input.applicationId))
    .for("share");
  if (!app) return null;
  const [old] = await tx
    .select({ id: document.id, fileName: document.fileName, uploadedAt: document.uploadedAt })
    .from(document)
    .innerJoin(schema.applicationDocument, eq(schema.applicationDocument.documentId, document.id))
    .where(and(eq(document.id, oldDocumentId), eq(schema.applicationDocument.applicationId, app.id), isNull(document.removedAt)))
    .for("update", { of: document });
  if (!old) return null;
  // The resume is the first document on the profile.
  const wasResume = (await listDocumentsTx(tx, app.id)).find((d) => !d.questionnaire)?.id === old.id;
  const now = new Date();
  await tx.update(document).set({ removedAt: now, removedBy: input.actorUserId }).where(eq(document.id, old.id));
  await tx.insert(document).values({
    id: input.documentId,
    personId: app.personId,
    storageKey: input.storageKey,
    fileName: input.fileName,
    mediaType: input.mediaType,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
    uploadedBy: input.actorUserId,
    uploadedAt: old.uploadedAt,
  });
  await tx.insert(schema.applicationDocument).values({ documentId: input.documentId, applicationId: app.id });
  await insertPendingTextTx(tx, input.documentId, now);
  await tx.update(schema.assessmentResult).set({ documentId: input.documentId }).where(eq(schema.assessmentResult.documentId, old.id));
  await tx.update(schema.onboardingTask).set({ documentId: input.documentId }).where(eq(schema.onboardingTask.documentId, old.id));
  await tx.update(schema.stepSubmission).set({ documentId: input.documentId }).where(eq(schema.stepSubmission.documentId, old.id));
  await appendHistoryTx(tx, {
    applicationId: app.id,
    actorUserId: input.actorUserId,
    kind: "document_added",
    fromValue: old.fileName,
    toValue: input.fileName,
    reason: wasResume ? REPLACED_RESUME : null,
    subjectId: input.documentId,
  });
  return {
    documentId: input.documentId,
    replacedDocumentId: old.id,
    applicationId: app.id,
    personId: app.personId,
    mediaType: input.mediaType,
    sizeBytes: input.sizeBytes,
  };
}

/** `application_history.reason` of a `document_added` entry that replaced the resume; never shown as a reason. */
export const REPLACED_RESUME = "resume";

/** E02-UX-38, 50: the application's documents that are not removed, oldest first (a resume added with the candidate leads). */
export async function listDocumentsTx(tx: Tx, applicationId: string): Promise<DocumentListItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return tx
    .select({
      id: document.id,
      fileName: document.fileName,
      mediaType: document.mediaType,
      sizeBytes: document.sizeBytes,
      uploadedAt: document.uploadedAt,
      textStatus: documentText.status,
      questionnaire: isQuestionnaireFileSql,
    })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .leftJoin(documentText, eq(documentText.documentId, document.id))
    .where(and(eq(schema.applicationDocument.applicationId, applicationId), isNull(document.removedAt)))
    .orderBy(asc(document.uploadedAt), asc(document.id));
}

/** E02-REQ-61: documents not removed, per application in the role. Applications with none are absent. */
export async function documentCountsTx(tx: Tx, roleId: string): Promise<Record<string, number>> {
  if (!roleIdSchema.safeParse(roleId).success) return {};
  const rows = await tx
    .select({ applicationId: schema.applicationDocument.applicationId, n: count() })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationDocument.applicationId))
    .where(and(eq(schema.application.roleId, roleId), isNull(document.removedAt)))
    .groupBy(schema.applicationDocument.applicationId);
  return Object.fromEntries(rows.map((r) => [r.applicationId, Number(r.n)]));
}

export type DocumentForLink = {
  id: string;
  applicationId: string;
  personId: string;
  fileName: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
  storageKey: string;
  removed: boolean;
};

/** The role's applications that have a resume: a document that is not removed and not a questionnaire. */
export async function resumeHoldersTx(tx: Tx, roleId: string): Promise<string[]> {
  if (!roleIdSchema.safeParse(roleId).success) return [];
  const rows = await tx
    .selectDistinct({ applicationId: schema.applicationDocument.applicationId })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationDocument.applicationId))
    .where(and(eq(schema.application.roleId, roleId), isNull(document.removedAt), sql`not ${isQuestionnaireFileSql}`));
  return rows.map((r) => r.applicationId);
}

/** What a file link needs: the stored object, its type and name, and whether it was removed. Null when unknown. */
export async function documentForLinkTx(tx: Tx, documentId: string): Promise<DocumentForLink | null> {
  if (!documentIdSchema.safeParse(documentId).success) return null;
  const [row] = await tx
    .select({
      id: document.id,
      applicationId: schema.applicationDocument.applicationId,
      personId: document.personId,
      fileName: document.fileName,
      mediaType: document.mediaType,
      sizeBytes: document.sizeBytes,
      storageKey: document.storageKey,
      removedAt: document.removedAt,
    })
    .from(document)
    .innerJoin(schema.applicationDocument, eq(schema.applicationDocument.documentId, document.id))
    .where(eq(document.id, documentId));
  if (!row) return null;
  const { removedAt, ...rest } = row;
  return { ...rest, removed: removedAt !== null };
}
