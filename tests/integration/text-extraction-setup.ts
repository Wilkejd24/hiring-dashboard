// Shared setup for the text extraction tests.

import { eq } from "drizzle-orm";
import { afterEach, beforeEach } from "vitest";
import { uploadDocument } from "@/data/access/documents";
import { documentText } from "@/data/core/schema";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { OcrError, setOcrServiceForTests, visionOcrService, type OcrService } from "@/data/platform/ocr";
import { buildDocx } from "@/tests/fixtures/docx";
import { buildPdf, type PdfPage } from "@/tests/fixtures/pdf";
import { recordedVisionResponse, replayFetch } from "@/tests/fixtures/vision";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const text = (line: string): PdfPage => ({ text: line });

export const scan: PdfPage = { scanned: true };

export const SIX_MINUTES = 6 * 60 * 1000;

export const later = (ms = SIX_MINUTES) => new Date(Date.now() + ms);

export const TEXT_PDF = buildPdf([text("Sam Rivera resume. Fluent in Spanish and English; led bilingual youth retreats.")]);

export const WORD = buildDocx("Cover letter\nI coordinated the summer camp kitchen for six seasons.");

export const SCANNED_LETTER = buildPdf([scan, scan]);

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

export const WORD97 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);

/** Pages of a PDF as unpdf reads them (each page's short text identifies it). */
export async function pdfPageTexts(pdf: Uint8Array): Promise<string[]> {
  const unpdf = await import("unpdf");
  const doc = await unpdf.getDocumentProxy(new Uint8Array(pdf));
  return (await unpdf.extractText(doc, { mergePages: false })).text;
}

/**
 * An OCR fake that records each call's PDF and pages, and answers for page k
 * "Scanned page k: <that page's own short text> …", so tests can tell which
 * original page each answer came from.
 */
export function fakeOcr(opts: { fail?: boolean } = {}) {
  const calls: number[][] = [];
  const pdfs: Uint8Array[] = [];
  const service: OcrService = {
    async readPdfPages(pdf, pages) {
      calls.push(pages);
      pdfs.push(new Uint8Array(pdf));
      if (opts.fail) throw new OcrError("http_503");
      const texts = await pdfPageTexts(pdf);
      return pages.map((page) => ({ page, text: `Scanned page ${page}: ${(texts[page - 1] ?? "").trim()} mentions the choir retreat budget.` }));
    },
  };
  return { service, calls, pdfs };
}

/** The recorded Vision response, replayed through the real adapter. */
export async function replayedVision() {
  const replay = replayFetch(await recordedVisionResponse());
  return { service: visionOcrService("test-only-vision-key", replay.fetchImpl), calls: replay.calls };
}

export async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  return { hm };
}

export async function samProfile() {
  const { hm } = await people();
  const role = await openRole(hm);
  const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, role, applicationId };
}

export async function upload(actor: Parameters<typeof uploadDocument>[0], applicationId: string, name: string, bytes: Uint8Array) {
  const result = await uploadDocument(actor, applicationId, { name, bytes });
  if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
  return result.data.documentId;
}

export async function textRow(documentId: string) {
  const [row] = await getDb().select().from(documentText).where(eq(documentText.documentId, documentId));
  return row;
}

export async function extractedEvents() {
  return (await auditEvents()).filter((e) => e.action === "document.text_extracted");
}

export let store: ReturnType<typeof memoryFileStore>;

export const setStore = (next: ReturnType<typeof memoryFileStore>) => {
  store = next;
};

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
    setOcrServiceForTests(null);
  });

  afterEach(() => {
    setFileStoreForTests(null);
    setOcrServiceForTests(undefined);
    setAfterResponseForTests(null);
  });
}
