// The company files a checklist task can attach: recording, opening and releasing them.

import { and, count, eq, isNull } from "drizzle-orm";
import * as z from "zod";
import type { DocumentMediaType } from "@/data/core/document-types";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/**
 * A file uploaded in the task dialog and then not attached (the dialog was cancelled, or another file was chosen):
 * marked removed when nothing uses it. Used or unknown files are left alone. The object is kept, as for any removed file.
 */
export async function discardCompanyFileTx(tx: Tx, fileId: string): Promise<void> {
  if (!z.uuid().safeParse(fileId).success) return;
  await releaseFileIfUnusedTx(tx, fileId);
}

/** Marks a company file removed when no template task uses it any more (the object is kept). */
export async function releaseFileIfUnusedTx(tx: Tx, fileId: string | null): Promise<void> {
  if (!fileId) return;
  const [{ uses }] = await tx.select({ uses: count() }).from(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.companyFileId, fileId));
  const [{ copies }] = await tx.select({ copies: count() }).from(schema.onboardingTask).where(eq(schema.onboardingTask.companyFileId, fileId));
  if (uses === 0 && copies === 0) await tx.update(schema.companyFile).set({ removedAt: new Date() }).where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
}

export type NewCompanyFile = { id: string; storageKey: string; fileName: string; mediaType: DocumentMediaType; byteSize: number };

/** The object key for a company file: no names in keys (AD-16). */
export function companyFileKeyFor(fileId: string): string {
  return `company/${fileId}`;
}

/** E08-REQ-18: records a stored company file. */
export async function addCompanyFileTx(tx: Tx, userId: string, file: NewCompanyFile): Promise<void> {
  await tx.insert(schema.companyFile).values({
    id: file.id,
    storageKey: file.storageKey,
    fileName: file.fileName,
    mediaType: file.mediaType,
    byteSize: file.byteSize,
    createdBy: userId,
    createdAt: new Date(),
  });
}

/** A company file a template task still uses (so a removed one is not served), for the staff link. */
export async function companyFileForOpenTx(tx: Tx, fileId: string): Promise<{ storageKey: string; fileName: string; mediaType: DocumentMediaType } | null> {
  if (!z.uuid().safeParse(fileId).success) return null;
  const [row] = await tx
    .select({ storageKey: schema.companyFile.storageKey, fileName: schema.companyFile.fileName, mediaType: schema.companyFile.mediaType })
    .from(schema.companyFile)
    .where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
  return row ?? null;
}
