import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { document, documentText, type DocumentTextMethod, type DocumentTextStatus } from "@/data/core/schema";
import type { DocumentMediaType } from "@/data/core/document-types";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema as documentIdSchema } from "./candidates";

/**
 * The `document_text` rows (AD-17). Each operation takes an open transaction
 * and checks no permission: the text extraction job reaches them through
 * `data/access/text-extraction.ts` as the `system` actor. A claim adds 1 to
 * `attempts` and stamps `updated_at`, so the upload path (which claims only
 * while `attempts = 0`) and the sweep (which claims only rows last touched
 * over 5 minutes ago) never run one row at once. Removed documents are never
 * claimed. No transaction is held while the file is read or OCR runs.
 */

/** Text extraction gives up after this many attempts (E02-REQ-45). */
export const MAX_EXTRACTION_ATTEMPTS = 3;
/** The sweep takes rows last touched longer ago than this. */
export const SWEEP_STALE_MS = 5 * 60 * 1000;
/** The sweep extracts at most this many documents per run. */
export const SWEEP_BATCH = 5;

export type ExtractionClaim = {
  documentId: string;
  storageKey: string;
  mediaType: DocumentMediaType;
  /** Attempts including this one. */
  attempts: number;
};

const claimColumns = {
  documentId: documentText.documentId,
  attempts: documentText.attempts,
  storageKey: document.storageKey,
  mediaType: document.mediaType,
};

/** E02-REQ-44: the row a new upload waits on, in the upload's transaction. */
export async function insertPendingTextTx(tx: Tx, documentId: string, now: Date = new Date()): Promise<void> {
  await tx.insert(documentText).values({ documentId, status: "pending", updatedAt: now }).onConflictDoNothing();
}

/** The upload path's claim: only a fresh `pending` row (attempts 0) of a document not removed. Null otherwise. */
export async function claimForExtractionTx(tx: Tx, documentId: string, now: Date = new Date()): Promise<ExtractionClaim | null> {
  if (!documentIdSchema.safeParse(documentId).success) return null;
  const [row] = await tx
    .select({ documentId: documentText.documentId })
    .from(documentText)
    .innerJoin(document, eq(document.id, documentText.documentId))
    .where(and(eq(documentText.documentId, documentId), eq(documentText.status, "pending"), eq(documentText.attempts, 0), isNull(document.removedAt)))
    .for("update", { of: documentText, skipLocked: true });
  if (!row) return null;
  return bumpAttemptTx(tx, row.documentId, now);
}

/**
 * The sweep's claim: at most `limit` `pending` rows of documents not removed,
 * last touched over 5 minutes before `now`, oldest first. Rows another run
 * holds are skipped (`FOR UPDATE SKIP LOCKED`).
 */
export async function claimSweepBatchTx(tx: Tx, now: Date, limit: number = SWEEP_BATCH): Promise<ExtractionClaim[]> {
  const before = new Date(now.getTime() - SWEEP_STALE_MS);
  const rows = await tx
    .select({ documentId: documentText.documentId })
    .from(documentText)
    .innerJoin(document, eq(document.id, documentText.documentId))
    .where(and(eq(documentText.status, "pending"), lt(documentText.updatedAt, before), isNull(document.removedAt)))
    .orderBy(asc(documentText.updatedAt), asc(documentText.documentId))
    .limit(limit)
    .for("update", { of: documentText, skipLocked: true });
  const claims: ExtractionClaim[] = [];
  for (const row of rows) {
    const claim = await bumpAttemptTx(tx, row.documentId, now);
    if (claim) claims.push(claim);
  }
  return claims;
}

async function bumpAttemptTx(tx: Tx, documentId: string, now: Date): Promise<ExtractionClaim | null> {
  await tx
    .update(documentText)
    .set({ attempts: sql`${documentText.attempts} + 1`, updatedAt: now })
    .where(eq(documentText.documentId, documentId));
  const [claim] = await tx
    .select(claimColumns)
    .from(documentText)
    .innerJoin(document, eq(document.id, documentText.documentId))
    .where(eq(documentText.documentId, documentId));
  return claim ?? null;
}

export type ExtractionOutcome = {
  status: DocumentTextStatus;
  method: DocumentTextMethod | null;
  body: string | null;
  ocrPages: number;
  errorCode: string | null;
};

export type SavedExtraction = { documentId: string; status: DocumentTextStatus; method: DocumentTextMethod | null; ocrPages: number; attempts: number };

/**
 * Saves an attempt's result. `pending` keeps the row for another attempt (no
 * body). Null when the row is gone or no longer `pending` (nothing written).
 */
export async function saveExtractionTx(tx: Tx, documentId: string, outcome: ExtractionOutcome, now: Date = new Date()): Promise<SavedExtraction | null> {
  const [row] = await tx
    .update(documentText)
    .set({
      status: outcome.status,
      method: outcome.status === "searchable" ? outcome.method : null,
      body: outcome.status === "searchable" ? outcome.body : null,
      ocrPages: sql`${documentText.ocrPages} + ${outcome.ocrPages}`,
      errorCode: outcome.errorCode,
      updatedAt: now,
    })
    .where(and(eq(documentText.documentId, documentId), eq(documentText.status, "pending")))
    .returning({
      documentId: documentText.documentId,
      status: documentText.status,
      method: documentText.method,
      ocrPages: documentText.ocrPages,
      attempts: documentText.attempts,
    });
  return row ?? null;
}
