import { extractText, isReadableType, storeFailure, unsupportedType, type Extraction } from "@/data/core/text-extraction";
import {
  claimForExtractionTx,
  claimSweepBatchTx,
  MAX_EXTRACTION_ATTEMPTS,
  saveExtractionTx,
  SWEEP_BATCH,
  type ExtractionClaim,
  type ExtractionOutcome,
  type SavedExtraction,
} from "@/data/hiring/document-text";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { getOcrService } from "@/data/platform/ocr";
import { recordSystemEvent, TEXT_EXTRACTION_ACTOR } from "./index";
import { errorFields } from "@/data/core/log";

/**
 * Text extraction as the `system` actor (E02-REQ-44, 45, AD-17, INV-9). Runs
 * after an upload answers, and from the 15-minute sweep, which also retries
 * and picks up the backfill. Each document: claim (short transaction), read
 * the file through `getFileStore()`, extract with no transaction held, then
 * save the result and record `document.text_extracted` in one transaction.
 * Event details hold only the status, method, OCR page count and attempts
 * (AD-15). Neither entry point ever throws to its caller.
 */

export type { SavedExtraction };

async function readStored(storageKey: string): Promise<Uint8Array | Extraction> {
  try {
    const stored = await getFileStore().get(storageKey);
    if (!stored) return storeFailure("file_missing");
    return new Uint8Array(await new Response(stored.body).arrayBuffer());
  } catch {
    return storeFailure("store_read_failed");
  }
}

/** One claimed document, from file to saved row and event. */
async function runClaim(claim: ExtractionClaim, now: () => Date): Promise<SavedExtraction | null> {
  let extraction: Extraction;
  if (claim.attempts > MAX_EXTRACTION_ATTEMPTS) {
    // Earlier attempts ended without saving (a crash or a timeout): stop here.
    extraction = { status: "not_searchable", method: null, body: null, ocrPages: 0, errorCode: null, retry: false };
  } else if (!isReadableType(claim.mediaType)) {
    // Final at once: the file is never read (no download, no read failure to retry).
    extraction = unsupportedType();
  } else {
    const bytes = await readStored(claim.storageKey);
    if (bytes instanceof Uint8Array) {
      try {
        extraction = await extractText(bytes, claim.mediaType, getOcrService());
      } catch {
        extraction = { status: "not_searchable", method: null, body: null, ocrPages: 0, errorCode: "parse_failed", retry: true };
      }
    } else {
      extraction = bytes;
    }
  }

  const final = !extraction.retry || claim.attempts >= MAX_EXTRACTION_ATTEMPTS;
  const outcome: ExtractionOutcome = {
    status: final ? extraction.status : "pending",
    method: extraction.method,
    body: extraction.body,
    ocrPages: extraction.ocrPages,
    errorCode: claim.attempts > MAX_EXTRACTION_ATTEMPTS ? "attempts_exhausted" : extraction.errorCode,
  };
  return getDb().transaction(async (tx) => {
    const saved = await saveExtractionTx(tx, claim.documentId, outcome, now());
    if (!saved) return null;
    await recordSystemEvent(tx, TEXT_EXTRACTION_ACTOR, {
      action: "document.text_extracted",
      record: { type: "document", id: saved.documentId },
      details: { status: saved.status, method: saved.method, ocrPages: saved.ocrPages, attempts: saved.attempts },
    });
    return saved;
  });
}

function logFailure(where: string, error: unknown) {
  // Never the text, the file name or a key: only where and the error's kind.
  console.error("text_extraction.failed", { where, ...errorFields(error) });
}

/**
 * Extracts one newly uploaded document's text (the upload route runs this
 * after it answers). Claims the row only while no attempt has started; null
 * when there was nothing to do or it failed (the sweep retries).
 */
export async function extractDocumentText(documentId: string, now: () => Date = () => new Date()): Promise<SavedExtraction | null> {
  try {
    const claim = await getDb().transaction((tx) => claimForExtractionTx(tx, documentId, now()));
    return claim ? await runClaim(claim, now) : null;
  } catch (error) {
    logFailure("upload", error);
    return null;
  }
}

/**
 * The 15-minute sweep: extracts at most 5 `pending` documents last touched
 * over 5 minutes before `now` (retries, the backfill, and uploads whose
 * after-response step never ran). Returns what it saved.
 */
export async function sweepPendingText(now: Date = new Date()): Promise<SavedExtraction[]> {
  let claims: ExtractionClaim[];
  try {
    claims = await getDb().transaction((tx) => claimSweepBatchTx(tx, now, SWEEP_BATCH));
  } catch (error) {
    logFailure("sweep_claim", error);
    return [];
  }
  const saved: SavedExtraction[] = [];
  for (const claim of claims) {
    try {
      const result = await runClaim(claim, () => new Date());
      if (result) saved.push(result);
    } catch (error) {
      logFailure("sweep", error);
    }
  }
  return saved;
}
