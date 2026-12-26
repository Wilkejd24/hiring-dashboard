import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { contentTypeFor, type DocumentMediaType } from "@/data/core/document-types";
import { document } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import * as hiring from "@/data/hiring/schema";
import { getDb, type Tx } from "@/data/platform/db";
import type { EmailAttachment } from "@/data/platform/email";
import { getFileStore } from "@/data/platform/files";
import { ATTACHMENTS_TOO_BIG, MAX_ATTACHMENTS_BYTES, type AttachmentRef, type AttachmentSource } from "./attachment-limits";
import * as schema from "./schema";

/**
 * The files on a message (Epic 16, story 9). Only two places can be attached from: the documents on this application
 * and the company files. Notes, votes and writeups are not files and are never offered. An uploaded file becomes a
 * document on the application first, so it has the same type and size checks, export and purge as any other.
 * No permission is checked: callers reach these through `data/access/`.
 */

export type AttachableFile = { source: AttachmentSource; id: string; fileName: string; sizeBytes: number };

export const ATTACHMENT_GONE = "One of the files is no longer available. Choose the files again.";

/** The files that can be attached: this application's documents, then the company files, newest first. */
export async function attachableFilesTx(tx: Tx, applicationId: string): Promise<AttachableFile[]> {
  const own = await tx
    .select({ id: document.id, fileName: document.fileName, sizeBytes: document.sizeBytes })
    .from(hiring.applicationDocument)
    .innerJoin(document, eq(document.id, hiring.applicationDocument.documentId))
    .where(and(eq(hiring.applicationDocument.applicationId, applicationId), isNull(document.removedAt)))
    .orderBy(desc(document.uploadedAt), desc(document.id));
  const company = await tx
    .select({ id: hiring.companyFile.id, fileName: hiring.companyFile.fileName, sizeBytes: hiring.companyFile.byteSize })
    .from(hiring.companyFile)
    .where(isNull(hiring.companyFile.removedAt))
    .orderBy(desc(hiring.companyFile.createdAt), desc(hiring.companyFile.id));
  return [...own.map((f) => ({ source: "document" as const, ...f })), ...company.map((f) => ({ source: "company" as const, ...f }))];
}

export type AttachmentRecord = {
  documentId: string | null;
  companyFileId: string | null;
  position: number;
  fileName: string;
  mediaType: DocumentMediaType;
  sizeBytes: number;
};

/** Checks each chosen file is one that may be attached to this application's message, and their size together. */
export async function resolveAttachmentsTx(tx: Tx, applicationId: string, refs: readonly AttachmentRef[]): Promise<AttachmentRecord[]> {
  const unique = [...new Map(refs.map((r) => [`${r.source}:${r.id}`, r])).values()];
  const records: AttachmentRecord[] = [];
  for (const [position, ref] of unique.entries()) {
    const [found] =
      ref.source === "document"
        ? await tx
            .select({ fileName: document.fileName, mediaType: document.mediaType, sizeBytes: document.sizeBytes })
            .from(hiring.applicationDocument)
            .innerJoin(document, eq(document.id, hiring.applicationDocument.documentId))
            .where(and(eq(hiring.applicationDocument.applicationId, applicationId), eq(document.id, ref.id), isNull(document.removedAt)))
        : await tx
            .select({ fileName: hiring.companyFile.fileName, mediaType: hiring.companyFile.mediaType, sizeBytes: hiring.companyFile.byteSize })
            .from(hiring.companyFile)
            .where(and(eq(hiring.companyFile.id, ref.id), isNull(hiring.companyFile.removedAt)));
    if (!found) throw new HiringInputError("invalid_input", ATTACHMENT_GONE, { attachments: ATTACHMENT_GONE });
    records.push({ documentId: ref.source === "document" ? ref.id : null, companyFileId: ref.source === "company" ? ref.id : null, position, ...found });
  }
  if (records.reduce((sum, r) => sum + r.sizeBytes, 0) > MAX_ATTACHMENTS_BYTES) {
    throw new HiringInputError("invalid_input", ATTACHMENTS_TOO_BIG, { attachments: ATTACHMENTS_TOO_BIG });
  }
  return records;
}

/**
 * The bytes of a message's recorded files, read just before it is sent (outside any transaction). Throws when one was
 * removed or can't be read: a message never goes out without a file it was meant to carry.
 */
export async function loadAttachments(messageId: string): Promise<EmailAttachment[]> {
  const rows = await getDb().transaction((tx) =>
    tx
      .select({
        fileName: schema.messageAttachment.fileName,
        mediaType: schema.messageAttachment.mediaType,
        documentKey: document.storageKey,
        documentRemovedAt: document.removedAt,
        companyKey: hiring.companyFile.storageKey,
        companyRemovedAt: hiring.companyFile.removedAt,
      })
      .from(schema.messageAttachment)
      .leftJoin(document, eq(document.id, schema.messageAttachment.documentId))
      .leftJoin(hiring.companyFile, eq(hiring.companyFile.id, schema.messageAttachment.companyFileId))
      .where(eq(schema.messageAttachment.messageId, messageId))
      .orderBy(asc(schema.messageAttachment.position)),
  );
  const files: EmailAttachment[] = [];
  for (const row of rows) {
    const key = row.documentKey ?? row.companyKey;
    const stored = key && !row.documentRemovedAt && !row.companyRemovedAt ? await getFileStore().get(key) : null;
    if (!stored) throw new Error("A recorded attachment is not available.");
    files.push({
      filename: row.fileName,
      content: new Uint8Array(await new Response(stored.body).arrayBuffer()),
      contentType: contentTypeFor(row.mediaType as DocumentMediaType),
    });
  }
  return files;
}
