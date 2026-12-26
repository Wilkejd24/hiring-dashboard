// Files that can't be read, and what is recorded.

import { describe, expect, it } from "vitest";
import { issueDocumentLink } from "@/data/access/document-links";
import { listDocuments } from "@/data/access/documents";
import { extractDocumentText, sweepPendingText } from "@/data/access/text-extraction";
import { extractText } from "@/data/core/text-extraction";
import { setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { buildPdf } from "@/tests/fixtures/pdf";
import { nonIdDetails } from "./helpers";
import {
  text,
  scan,
  SIX_MINUTES,
  later,
  TEXT_PDF,
  SCANNED_LETTER,
  PNG,
  WORD97,
  fakeOcr,
  replayedVision,
  samProfile,
  upload,
  textRow,
  extractedEvents,
  store,
  suiteHooks,
} from "./text-extraction-setup";

describe("text extraction (story 2.5, AD-17)", () => {
  suiteHooks();

  it("E02-REQ-45: a PNG, a .doc, and a fully scanned PDF whose OCR fails 3 times are not searchable, still listed and downloadable", async () => {
    setOcrServiceForTests(fakeOcr({ fail: true }).service);
    const { hm, applicationId } = await samProfile();
    const pngId = await upload(hm, applicationId, "Certificate photo.png", PNG);
    const docId = await upload(hm, applicationId, "Old letter.doc", WORD97);
    const scanId = await upload(hm, applicationId, "Reference letter.pdf", SCANNED_LETTER);
    for (const id of [pngId, docId, scanId]) await extractDocumentText(id);

    expect(await textRow(pngId)).toMatchObject({ status: "not_searchable", attempts: 1, errorCode: "unsupported_type", body: null });
    expect(await textRow(docId)).toMatchObject({ status: "not_searchable", attempts: 1, errorCode: "unsupported_type" });
    // OCR failed on a PDF with no text layer: retried by the sweep, up to 3 attempts.
    expect(await textRow(scanId)).toMatchObject({ status: "pending", attempts: 1, errorCode: "ocr_failed" });
    await sweepPendingText(later());
    expect(await textRow(scanId)).toMatchObject({ status: "pending", attempts: 2 });
    await sweepPendingText(later(2 * SIX_MINUTES));
    expect(await textRow(scanId)).toMatchObject({ status: "not_searchable", attempts: 3, errorCode: "ocr_failed" });
    await sweepPendingText(later(3 * SIX_MINUTES));
    expect((await textRow(scanId)).attempts).toBe(3); // final: never claimed again

    const docs = await listDocuments(hm, applicationId);
    expect(docs.map((d) => [d.fileName, d.textStatus])).toEqual([
      ["Certificate photo.png", "not_searchable"],
      ["Old letter.doc", "not_searchable"],
      ["Reference letter.pdf", "not_searchable"],
    ]);
    for (const d of docs) expect((await issueDocumentLink(hm, d.id, "attachment")).ok).toBe(true);
  });

  it("an unreadable type is final at once without reading the file: a PNG whose stored object is missing", async () => {
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Certificate photo.png", PNG);
    await store.delete(`documents/${id}`);
    let reads = 0;
    setFileStoreForTests({ ...store, get: async (key) => (reads++, store.get(key)) });
    await extractDocumentText(id);
    expect(reads).toBe(0);
    expect(await textRow(id)).toMatchObject({ status: "not_searchable", attempts: 1, errorCode: "unsupported_type" });
  });

  it("OCR fails on a mixed PDF: the text-layer pages are searchable, method text, no retry", async () => {
    const ocr = fakeOcr({ fail: true });
    const result = await extractText(buildPdf([text("The typed page of this letter is readable."), scan]), "application/pdf", ocr.service);
    expect(result).toMatchObject({ status: "searchable", method: "text", retry: false, errorCode: "ocr_failed" });
    expect(result.body).toContain("typed page");
  });

  it("no OCR key: a scanned PDF is not searchable at once, with no retry; text pages still searchable", async () => {
    setOcrServiceForTests(null);
    const { hm, applicationId } = await samProfile();
    const scanId = await upload(hm, applicationId, "Scan.pdf", SCANNED_LETTER);
    const mixedId = await upload(hm, applicationId, "Mixed.pdf", buildPdf([text("A typed first page with enough words."), scan]));
    await extractDocumentText(scanId);
    await extractDocumentText(mixedId);
    expect(await textRow(scanId)).toMatchObject({ status: "not_searchable", attempts: 1, errorCode: "ocr_unavailable" });
    expect(await textRow(mixedId)).toMatchObject({ status: "searchable", method: "text", errorCode: "ocr_unavailable" });
  });

  it("system actor: document.text_extracted has no user, actor system, and only status, method, OCR pages and attempts", async () => {
    setOcrServiceForTests((await replayedVision()).service);
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Reference letter.pdf", SCANNED_LETTER);
    await extractDocumentText(id);
    const [event] = await extractedEvents();
    expect(event).toMatchObject({ actorUserId: null, outcome: "allowed", recordType: "document", recordId: id });
    expect(event.details).toEqual({ actor: "system", status: "searchable", method: "ocr", ocrPages: 2, attempts: 1 });
    expect(nonIdDetails(event.details, new Set(["system", "searchable", "not_searchable", "pending", "text", "ocr", "mixed"]))).toEqual([]);
    expect(JSON.stringify(event.details)).not.toMatch(/Reference|Spanish/);
  });

  it("a missing stored file is retried, then not searchable (file_missing)", async () => {
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Resume.pdf", TEXT_PDF);
    await store.delete(`documents/${id}`);
    await extractDocumentText(id);
    expect(await textRow(id)).toMatchObject({ status: "pending", attempts: 1, errorCode: "file_missing" });
    await sweepPendingText(later());
    await sweepPendingText(later(2 * SIX_MINUTES));
    expect(await textRow(id)).toMatchObject({ status: "not_searchable", attempts: 3, errorCode: "file_missing" });
    expect((await extractedEvents()).map((e) => e.details.status)).toEqual(["pending", "pending", "not_searchable"]);
  });

  it("a store that throws on read never throws to the caller; the row waits for the sweep", async () => {
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Resume.pdf", TEXT_PDF);
    const broken: FileStore = { ...store, get: async () => Promise.reject(new Error("R2 down")) };
    setFileStoreForTests(broken);
    await expect(extractDocumentText(id)).resolves.toMatchObject({ status: "pending" });
    expect(await textRow(id)).toMatchObject({ status: "pending", errorCode: "store_read_failed" });
  });
});
