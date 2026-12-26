import type { DocumentTextMethod } from "./schema";
import type { DocumentMediaType } from "./document-types";
import type { OcrService } from "@/data/platform/ocr";
import { zipGrowthWithin } from "./zip-size";

/**
 * Reads a document's text for search (E02-REQ-44, 45, AD-17). No database
 * and no storage: the caller hands in the bytes and the OCR adapter (or null
 * when no key is set). `.txt` is decoded as UTF-8, `.docx` read by mammoth,
 * and PDF read by unpdf page by page; only PDF pages with under 20 characters
 * of text go to OCR, the first 20 of them, 5 per call. Only those scanned
 * pages leave the app, copied (pdf-lib) into a temporary PDF of at most 5
 * pages per call; the whole file is never sent. Every other type is
 * not searchable at once. OCR text is untrusted data: it is stored for search
 * and only ever shown as plain text.
 */

/** Types whose text is read. A positive list: any type added later (`.odt`) is not searchable until listed here. */
const READABLE_TYPES = new Set<string>([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

/** A PDF page with fewer characters than this (whitespace collapsed) counts as scanned. */
export const SCANNED_PAGE_MIN_CHARS = 20;
/** At most this many scanned pages per document go to OCR. */
export const MAX_OCR_PAGES = 20;
export const OCR_PAGES_PER_CALL = 5;
/** Vision's inline request limit is unconfirmed: a temporary PDF of scanned pages larger than this is not sent (`ocr_too_large`). */
export const MAX_OCR_PDF_BYTES = 7.5 * 1024 * 1024;
/** The most a Word file may grow by when unpacked, to be read. */
export const MAX_DOCX_GROWTH_BYTES = 8_000_000;
/** Stored text is capped at this many UTF-8 bytes. */
export const MAX_BODY_BYTES = 1_000_000;

export type ExtractionErrorCode =
  | "unsupported_type"
  | "no_text"
  | "parse_failed"
  | "ocr_unavailable"
  | "ocr_too_large"
  | "ocr_failed"
  | "store_read_failed"
  | "file_missing";

export type Extraction = {
  status: "searchable" | "not_searchable";
  method: DocumentTextMethod | null;
  body: string | null;
  /** Pages sent to OCR. */
  ocrPages: number;
  errorCode: ExtractionErrorCode | null;
  /** True when a later attempt might succeed (a store read, a parse, or OCR on a PDF with no text layer failed). */
  retry: boolean;
};

/** U+E000 and U+E001 mark search highlights; they never appear in stored text. */
const HIGHLIGHT_MARKERS = /[]/g;

export function stripHighlightMarkers(text: string): string {
  return text.replace(HIGHLIGHT_MARKERS, "");
}

/** Cuts text to at most `max` UTF-8 bytes without splitting a character. */
export function capUtf8(text: string, max: number = MAX_BODY_BYTES): string {
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength <= max) return text;
  let end = max;
  // Step back past continuation bytes (10xxxxxx) to a character boundary.
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end -= 1;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

const collapsed = (text: string) => text.replace(/\s+/g, " ").trim();

function done(body: string, method: DocumentTextMethod, ocrPages: number, errorCode: ExtractionErrorCode | null = null): Extraction {
  const cleaned = capUtf8(stripHighlightMarkers(body).trim());
  if (!collapsed(cleaned)) return notSearchable("no_text", false, ocrPages);
  return { status: "searchable", method, body: cleaned, ocrPages, errorCode, retry: false };
}

function notSearchable(errorCode: ExtractionErrorCode, retry: boolean, ocrPages = 0): Extraction {
  return { status: "not_searchable", method: null, body: null, ocrPages, errorCode, retry };
}

/** True when this type's text is read; any other type is not searchable at once, without reading the file. */
export function isReadableType(mediaType: string): boolean {
  return READABLE_TYPES.has(mediaType);
}

/** The final result for a type whose text is never read. */
export function unsupportedType(): Extraction {
  return notSearchable("unsupported_type", false);
}

/** A failure to read the stored file: worth another attempt. */
export function storeFailure(errorCode: "store_read_failed" | "file_missing"): Extraction {
  return notSearchable(errorCode, true);
}

/** Copies, so a library that transfers or detaches the buffer never touches the caller's bytes. */
const copy = (bytes: Uint8Array) => new Uint8Array(bytes);

async function readDocx(bytes: Uint8Array): Promise<string> {
  const [{ default: mammoth }, { Buffer }] = await Promise.all([import("mammoth"), import("node:buffer")]);
  const data = copy(bytes);
  // Node's mammoth reads `buffer`; its browser build reads `arrayBuffer`. Both are given.
  const input = { buffer: Buffer.from(data), arrayBuffer: data.buffer } as unknown as Parameters<typeof mammoth.extractRawText>[0];
  const result = await mammoth.extractRawText(input);
  return result.value;
}

async function readPdfPages(bytes: Uint8Array): Promise<string[]> {
  const { extractText: unpdfText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(copy(bytes));
  try {
    const { text } = await unpdfText(pdf, { mergePages: false });
    return text;
  } finally {
    await pdf.loadingTask.destroy().catch(() => {});
  }
}

async function extractPdf(bytes: Uint8Array, ocr: OcrService | null): Promise<Extraction> {
  let pages: string[];
  try {
    pages = await readPdfPages(bytes);
  } catch {
    return notSearchable("parse_failed", true);
  }
  const layer = pages.map((p) => (collapsed(p).length < SCANNED_PAGE_MIN_CHARS ? null : p));
  const scanned = layer.flatMap((p, i) => (p === null ? [i + 1] : []));
  const hasLayer = layer.some((p) => p !== null);
  const joinPages = (ocrText: Map<number, string>) =>
    pages
      .map((p, i) => layer[i] ?? ocrText.get(i + 1) ?? "")
      .filter((p) => collapsed(p))
      .join("\n\n");

  if (scanned.length === 0) return done(joinPages(new Map()), "text", 0);
  // Final at once: no key. The text pages stay searchable.
  if (!ocr) return hasLayer ? done(joinPages(new Map()), "text", 0, "ocr_unavailable") : notSearchable("ocr_unavailable", false);

  const toRead = scanned.slice(0, MAX_OCR_PAGES);
  const ocrText = new Map<number, string>();
  let sent = 0;
  let failed = false;
  let tooLarge = false;
  try {
    const { PDFDocument } = await import("pdf-lib");
    // Loaded once per document; each batch becomes its own temporary PDF.
    const source = await PDFDocument.load(copy(bytes), { ignoreEncryption: true });
    for (let i = 0; i < toRead.length; i += OCR_PAGES_PER_CALL) {
      const batch = toRead.slice(i, i + OCR_PAGES_PER_CALL);
      const temp = await PDFDocument.create();
      for (const page of await temp.copyPages(source, batch.map((p) => p - 1))) temp.addPage(page);
      const subset = await temp.save();
      // The limit applies to the temporary PDF: an oversized batch is not sent (final).
      if (subset.byteLength > MAX_OCR_PDF_BYTES) {
        tooLarge = true;
        continue;
      }
      sent += batch.length;
      // Page k of the temporary PDF is original page batch[k - 1].
      for (const { page, text } of await ocr.readPdfPages(subset, batch.map((_, k) => k + 1))) {
        const original = batch[page - 1];
        if (original !== undefined && collapsed(text)) ocrText.set(original, text);
      }
    }
  } catch {
    // An OCR error, or pdf-lib failing to load or build: counts as an OCR failure.
    failed = true;
  }

  // OCR failed on a PDF with no text layer: try again later (up to 3 attempts).
  if (failed && !hasLayer) return notSearchable("ocr_failed", true, sent);
  if (!failed && tooLarge && !hasLayer && ocrText.size === 0) return notSearchable("ocr_too_large", false, sent);
  const method: DocumentTextMethod = ocrText.size === 0 ? "text" : hasLayer ? "mixed" : "ocr";
  return done(joinPages(ocrText), method, sent, failed ? "ocr_failed" : tooLarge ? "ocr_too_large" : null);
}

export async function extractText(bytes: Uint8Array, mediaType: DocumentMediaType | string, ocr: OcrService | null): Promise<Extraction> {
  if (!isReadableType(mediaType)) return unsupportedType();
  if (mediaType === "text/plain") return done(new TextDecoder("utf-8").decode(bytes), "text", 0);
  if (mediaType === "application/pdf") return extractPdf(bytes, ocr);
  try {
    // The unpacked size is checked first.
    if (!zipGrowthWithin(bytes, MAX_DOCX_GROWTH_BYTES)) return notSearchable("parse_failed", false);
    return done(await readDocx(bytes), "text", 0);
  } catch {
    return notSearchable("parse_failed", true);
  }
}
