import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * The OCR adapter (AD-11, AD-19). Only this module calls an OCR service:
 * Google Cloud Vision `files:annotate` with `DOCUMENT_TEXT_DETECTION`, the
 * given PDF inline over HTTPS, at most 5 pages per call. Callers hand it only
 * a temporary PDF of a document's scanned pages, never the whole file;
 * images, Word and text files never leave the app (INV-10).
 * The API key travels in the `X-Goog-Api-Key` header only: never in the URL,
 * a log line or an error message. Tests swap in a fake with
 * `setOcrServiceForTests`; they never call Vision.
 */

export interface OcrService {
  /** Reads text from the listed 1-based pages of a PDF. At most 5 pages per call. */
  readPdfPages(pdf: Uint8Array, pages: number[]): Promise<{ page: number; text: string }[]>;
}

/** Vision allows at most 5 pages per synchronous `files:annotate` request. */
export const MAX_OCR_PAGES_PER_CALL = 5;
/** AD-19: a call that takes longer than this is a failure. */
export const OCR_TIMEOUT_MS = 30_000;

export const VISION_ANNOTATE_URL = "https://vision.googleapis.com/v1/files:annotate";

/** An OCR call failed. `code` is safe to store and log (no key, no text). */
export class OcrError extends Error {
  constructor(readonly code: string) {
    super(`OCR failed: ${code}`);
    this.name = "OcrError";
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** The parts of a `files:annotate` response this adapter reads (Vision v1 discovery schema). */
type AnnotateFileResponse = {
  error?: { code?: number; message?: string };
  responses?: {
    error?: { code?: number; message?: string };
    fullTextAnnotation?: { text?: string };
    context?: { pageNumber?: number };
  }[];
};

/** Google Cloud Vision, authenticated by an API key restricted to the Vision API. */
export function visionOcrService(apiKey: string, fetchImpl: typeof fetch = fetch): OcrService {
  return {
    async readPdfPages(pdf, pages) {
      if (pages.length === 0) return [];
      if (pages.length > MAX_OCR_PAGES_PER_CALL) throw new OcrError("too_many_pages");
      if (!pages.every((p) => Number.isInteger(p) && p >= 1)) throw new OcrError("bad_page_number");
      const body = JSON.stringify({
        requests: [
          {
            inputConfig: { content: toBase64(pdf), mimeType: "application/pdf" },
            features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
            pages,
          },
        ],
      });
      let response: Response;
      try {
        response = await fetchImpl(VISION_ANNOTATE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8", "X-Goog-Api-Key": apiKey },
          body,
          signal: AbortSignal.timeout(OCR_TIMEOUT_MS),
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        throw new OcrError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network");
      }
      if (!response.ok) throw new OcrError(`http_${response.status}`);
      let parsed: { responses?: AnnotateFileResponse[] };
      try {
        parsed = (await response.json()) as { responses?: AnnotateFileResponse[] };
      } catch {
        throw new OcrError("bad_response");
      }
      const file = parsed.responses?.[0];
      if (!file || !Array.isArray(file.responses)) throw new OcrError("bad_response");
      if (file.error) throw new OcrError("file_error");
      const asked = new Set(pages);
      const out: { page: number; text: string }[] = [];
      file.responses.forEach((r, i) => {
        if (r.error) throw new OcrError("page_error");
        // Keep only the page's text: the adapter drops every other field (AD-19).
        const page = r.context?.pageNumber ?? pages[i];
        if (typeof page !== "number" || !asked.has(page)) return;
        out.push({ page, text: typeof r.fullTextAnnotation?.text === "string" ? r.fullTextAnnotation.text : "" });
      });
      return out;
    },
  };
}

let override: OcrService | null | undefined;

/** Tests: use this service (or null: no key); `undefined` restores the default. */
export function setOcrServiceForTests(service: OcrService | null | undefined) {
  override = service;
}

function visionKey(): string | undefined {
  try {
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const key = env.GOOGLE_VISION_API_KEY;
    if (typeof key === "string" && key) return key;
  } catch {
    // Not running inside a Cloudflare request (local Node, tests).
  }
  return process.env.GOOGLE_VISION_API_KEY || undefined;
}

/** The OCR service for this request, or null when no key is set: scanned pages stay unread. */
export function getOcrService(): OcrService | null {
  if (override !== undefined) return override;
  const key = visionKey();
  return key ? visionOcrService(key) : null;
}
