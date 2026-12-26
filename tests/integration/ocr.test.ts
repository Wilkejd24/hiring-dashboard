import { afterEach, describe, expect, it, vi } from "vitest";
import { getOcrService, OcrError, setOcrServiceForTests, visionOcrService, VISION_ANNOTATE_URL } from "@/data/platform/ocr";
import { buildPdf } from "@/tests/fixtures/pdf";
import { recordedVisionResponse, replayFetch } from "@/tests/fixtures/vision";

const KEY = "test-only-vision-key";
const PDF = buildPdf([{ scanned: true }, { scanned: true }]);

describe("OCR adapter (AD-19): Google Cloud Vision files:annotate, replayed", () => {
  afterEach(() => {
    setOcrServiceForTests(undefined);
    delete process.env.GOOGLE_VISION_API_KEY;
    vi.restoreAllMocks();
  });

  it("sends the PDF inline with DOCUMENT_TEXT_DETECTION and the pages; the key only in the X-Goog-Api-Key header", async () => {
    const { fetchImpl, calls } = replayFetch(await recordedVisionResponse());
    const pages = await visionOcrService(KEY, fetchImpl).readPdfPages(PDF, [1, 2]);

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(VISION_ANNOTATE_URL);
    expect(calls[0].url).not.toContain(KEY);
    expect(calls[0].init.method).toBe("POST");
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get("x-goog-api-key")).toBe(KEY);
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(calls[0].init.body));
    expect(String(calls[0].init.body)).not.toContain(KEY);
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0].features).toEqual([{ type: "DOCUMENT_TEXT_DETECTION" }]);
    expect(body.requests[0].pages).toEqual([1, 2]);
    expect(body.requests[0].inputConfig.mimeType).toBe("application/pdf");
    expect(new Uint8Array(Buffer.from(body.requests[0].inputConfig.content, "base64"))).toEqual(PDF);

    // Only each page's fullTextAnnotation.text is kept, keyed by context.pageNumber.
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
    expect(pages[0].text).toContain("Spanish-language worship nights");
    expect(pages[1].text).toContain("careful with church funds");
    expect(Object.keys(pages[0]).sort()).toEqual(["page", "text"]);
  });

  it("refuses more than 5 pages in one call without calling Vision", async () => {
    const { fetchImpl, calls } = replayFetch("{}");
    await expect(visionOcrService(KEY, fetchImpl).readPdfPages(PDF, [1, 2, 3, 4, 5, 6])).rejects.toBeInstanceOf(OcrError);
    expect(calls).toHaveLength(0);
  });

  it("an HTTP error, a file error, a page error, a bad body, a network failure and a timeout all throw OcrError without the key", async () => {
    const cases: [typeof fetch, string][] = [
      [replayFetch("{}", 403).fetchImpl, "http_403"],
      [replayFetch(JSON.stringify({ responses: [{ error: { code: 3, message: "bad" }, responses: [] }] })).fetchImpl, "file_error"],
      [replayFetch(JSON.stringify({ responses: [{ responses: [{ error: { code: 13 } }] }] })).fetchImpl, "page_error"],
      [replayFetch("not json").fetchImpl, "bad_response"],
      [(async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch, "network"],
      [(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }) as typeof fetch, "timeout"],
    ];
    for (const [fetchImpl, code] of cases) {
      const error = await visionOcrService(KEY, fetchImpl)
        .readPdfPages(PDF, [1])
        .catch((e: unknown) => e);
      expect(error, code).toBeInstanceOf(OcrError);
      expect((error as OcrError).code).toBe(code);
      expect(String((error as Error).message)).not.toContain(KEY);
    }
  });

  it("a 30-second timeout is set on every call", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { fetchImpl } = replayFetch(await recordedVisionResponse());
    await visionOcrService(KEY, fetchImpl).readPdfPages(PDF, [1]);
    expect(timeout).toHaveBeenCalledWith(30_000);
  });

  it("getOcrService: null without GOOGLE_VISION_API_KEY; a Vision service with it; the test hook wins", async () => {
    delete process.env.GOOGLE_VISION_API_KEY;
    expect(getOcrService()).toBeNull();
    process.env.GOOGLE_VISION_API_KEY = KEY;
    expect(getOcrService()).not.toBeNull();
    const fake = { readPdfPages: async () => [] };
    setOcrServiceForTests(fake);
    expect(getOcrService()).toBe(fake);
    setOcrServiceForTests(null);
    expect(getOcrService()).toBeNull();
  });
});
