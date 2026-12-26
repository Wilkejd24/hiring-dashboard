// Extracting text from PDFs, Word files and scans.

import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { extractDocumentText } from "@/data/access/text-extraction";
import { document, documentText, person } from "@/data/core/schema";
import { extractText, MAX_DOCX_GROWTH_BYTES } from "@/data/core/text-extraction";
import { getDb } from "@/data/platform/db";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { buildDocx } from "@/tests/fixtures/docx";
import { buildPdf } from "@/tests/fixtures/pdf";
import { ownerDb } from "./helpers";
import {
  DOCX_TYPE,
  text,
  scan,
  TEXT_PDF,
  WORD,
  SCANNED_LETTER,
  pdfPageTexts,
  fakeOcr,
  replayedVision,
  people,
  samProfile,
  upload,
  textRow,
  suiteHooks,
} from "./text-extraction-setup";

describe("the unpacked size of a Word file", () => {
  const packed = (chars: number) =>
    zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
      "word/document.xml": strToU8(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${"a".repeat(chars)}</w:t></w:r></w:p></w:body></w:document>`),
    });

  it("is checked before the text is read", async () => {
    const big = packed(MAX_DOCX_GROWTH_BYTES + 100_000);
    expect(await extractText(big, DOCX_TYPE, null)).toMatchObject({ status: "not_searchable", errorCode: "parse_failed", retry: false });
    // Measured, not taken from the size the file lists.
    const view = new DataView(big.buffer, big.byteOffset, big.byteLength);
    for (let i = 0; i + 46 < big.length; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true);
    expect(await extractText(big, DOCX_TYPE, null)).toMatchObject({ status: "not_searchable", errorCode: "parse_failed", retry: false });
    expect(await extractText(packed(5000), DOCX_TYPE, null)).toMatchObject({ status: "searchable", body: "a".repeat(5000) });
  });
});

describe("text extraction (story 2.5, AD-17)", () => {
  suiteHooks();

  it("unpdf and mammoth import and run in Node", async () => {
    const unpdf = await import("unpdf");
    const pdf = await unpdf.getDocumentProxy(buildPdf([text("Hello from unpdf in Node"), scan]));
    const { totalPages, text: pages } = await unpdf.extractText(pdf, { mergePages: false });
    expect(totalPages).toBe(2);
    expect(pages[0]).toContain("Hello from unpdf in Node");
    expect(pages[1].trim()).toBe("");
    const { default: mammoth } = await import("mammoth");
    const raw = await mammoth.extractRawText({ buffer: Buffer.from(buildDocx("Hello from mammoth")) });
    expect(raw.value).toContain("Hello from mammoth");
  });

  it("migration 0008: document_text with its checks, the GIN index, and a pending backfill for earlier documents", async () => {
    const journal = JSON.parse(await readFile("db/migrations/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    expect(journal.entries.map((e) => e.tag)).toContain("0008_document_text");
    const indexes = await getDb().execute<{ indexname: string; indexdef: string }>(
      sql`select indexname, indexdef from pg_indexes where tablename = 'document_text'`,
    );
    expect(indexes.rows.find((r) => r.indexname === "document_text_search_idx")?.indexdef).toMatch(/USING gin/);

    const { hm } = await people();
    const p = uuidv7();
    await getDb().insert(person).values({ id: p, name: "Earlier Applicant" });
    const ids = [uuidv7(), uuidv7()];
    for (const id of ids) {
      await getDb()
        .insert(document)
        .values({ id, personId: p, storageKey: `documents/${id}`, fileName: "a.pdf", mediaType: "application/pdf", sizeBytes: 10, sha256: "x", uploadedBy: hm.userId });
    }
    // The migration's backfill statement, run again over documents saved "before 0008".
    const migration = await readFile("db/migrations/0008_document_text.sql", "utf8");
    const backfill = migration.split("--> statement-breakpoint").find((s) => s.includes("INSERT INTO"))!;
    await ownerDb().execute(sql.raw(backfill));
    await ownerDb().execute(sql.raw(backfill)); // idempotent
    const rows = await getDb().select().from(documentText);
    expect(rows.map((r) => r.documentId).sort()).toEqual([...ids].sort());
    expect(rows.every((r) => r.status === "pending" && r.attempts === 0 && r.body === null)).toBe(true);

    await expect(getDb().update(documentText).set({ status: "done" as never }).where(eq(documentText.documentId, ids[0]))).rejects.toThrow();
    await expect(getDb().update(documentText).set({ method: "magic" as never }).where(eq(documentText.documentId, ids[0]))).rejects.toThrow();
    await expect(getDb().update(documentText).set({ attempts: -1 }).where(eq(documentText.documentId, ids[0]))).rejects.toThrow();
  });

  it("E02-REQ-44: a text PDF, a Word file and a scanned PDF (recorded Vision response) become searchable: text, text, ocr", async () => {
    const vision = await replayedVision();
    setOcrServiceForTests(vision.service);
    const { hm, applicationId } = await samProfile();
    const pdfId = await upload(hm, applicationId, "Resume.pdf", TEXT_PDF);
    const docxId = await upload(hm, applicationId, "Cover letter.docx", WORD);
    const scanId = await upload(hm, applicationId, "Reference letter.pdf", SCANNED_LETTER);
    for (const id of [pdfId, docxId, scanId]) expect((await textRow(id)).status).toBe("pending");

    for (const id of [pdfId, docxId, scanId]) await extractDocumentText(id);

    expect(await textRow(pdfId)).toMatchObject({ status: "searchable", method: "text", ocrPages: 0, attempts: 1 });
    expect((await textRow(pdfId)).body).toContain("bilingual youth retreats");
    expect(await textRow(docxId)).toMatchObject({ status: "searchable", method: "text", ocrPages: 0 });
    expect((await textRow(docxId)).body).toContain("summer camp kitchen");
    expect(await textRow(scanId)).toMatchObject({ status: "searchable", method: "ocr", ocrPages: 2, errorCode: null });
    expect((await textRow(scanId)).body).toContain("Spanish-language worship nights");
    expect(vision.calls).toHaveLength(1); // only the scanned PDF left the app
    const sentRequest = JSON.parse(String(vision.calls[0].init.body)).requests[0];
    expect(sentRequest.pages).toEqual([1, 2]);
    // The request holds the temporary PDF of the scanned pages, not the uploaded file.
    const sentPdf = new Uint8Array(Buffer.from(sentRequest.inputConfig.content, "base64"));
    expect(sentPdf).not.toEqual(SCANNED_LETTER);
    expect(await pdfPageTexts(sentPdf)).toHaveLength(2);

    // The generated search vector indexes the words.
    const hit = await getDb().execute<{ document_id: string }>(
      sql`select document_id from document_text where search @@ websearch_to_tsquery('english', 'worship nights')`,
    );
    expect(hit.rows.map((r) => r.document_id)).toEqual([scanId]);
  });

  it("only pages under 20 characters go to OCR: 3 text pages and 2 scanned give method mixed", async () => {
    const ocr = fakeOcr();
    // "p2" and "p4" are under 20 characters, so pages 2 and 4 count as scanned.
    const pdf = buildPdf([text("Page one has plenty of text on it."), text("p2"), text("Page three also has text to read."), text("p4"), text("Page five is a full page of words.")]);
    const result = await extractText(pdf, "application/pdf", ocr.service);
    // Only the scanned pages leave the app: a 2-page temporary PDF, pages [1, 2], never the original.
    expect(ocr.calls).toEqual([[1, 2]]);
    expect(ocr.pdfs[0]).not.toEqual(pdf);
    expect((await pdfPageTexts(ocr.pdfs[0])).map((t) => t.trim())).toEqual(["p2", "p4"]);
    expect(result).toMatchObject({ status: "searchable", method: "mixed", ocrPages: 2, retry: false, errorCode: null });
    // Subset page k lands on its original page.
    const body = result.body!;
    expect(body.indexOf("Page one")).toBeLessThan(body.indexOf("Scanned page 1: p2 "));
    expect(body.indexOf("Scanned page 1: p2 ")).toBeLessThan(body.indexOf("Page three"));
    expect(body.indexOf("Page three")).toBeLessThan(body.indexOf("Scanned page 2: p4 "));
    expect(body.indexOf("Scanned page 2: p4 ")).toBeLessThan(body.indexOf("Page five"));
  });

  it("more than 20 scanned pages: the first 20 only, 5 per call", async () => {
    const ocr = fakeOcr();
    const pages = Array.from({ length: 23 }, (_, i) => text(`p${String(i + 1).padStart(2, "0")}`));
    const result = await extractText(buildPdf(pages), "application/pdf", ocr.service);
    expect(ocr.calls).toEqual([1, 2, 3, 4].map(() => [1, 2, 3, 4, 5]));
    expect(await Promise.all(ocr.pdfs.map(async (p) => (await pdfPageTexts(p)).map((t) => t.trim())))).toEqual([
      ["p01", "p02", "p03", "p04", "p05"],
      ["p06", "p07", "p08", "p09", "p10"],
      ["p11", "p12", "p13", "p14", "p15"],
      ["p16", "p17", "p18", "p19", "p20"],
    ]);
    expect(result).toMatchObject({ status: "searchable", method: "ocr", ocrPages: 20 });
    expect(result.body).toContain(": p20 ");
    expect(result.body).not.toContain("p21");
  });

  it("the 7.5 MB limit applies to the temporary PDF: a large PDF with small scanned pages is read; an oversized batch is not sent", async () => {
    const MB = 1024 * 1024;
    // 8 MB of heavy typed pages, one small scanned page: OCR reads it.
    const ocr = fakeOcr();
    const big = buildPdf([{ text: "A large file with one heavy typed cover page.", padBytes: 8 * MB }, text("s2")]);
    expect(big.byteLength).toBeGreaterThan(8 * MB);
    const read = await extractText(big, "application/pdf", ocr.service);
    expect(read).toMatchObject({ status: "searchable", method: "mixed", ocrPages: 1, errorCode: null });
    expect(ocr.pdfs[0].byteLength).toBeLessThan(MB);

    // A scanned page heavy enough that its temporary PDF passes 7.5 MB: not sent, final; the text pages stay searchable.
    const heavy = fakeOcr();
    const mixed = buildPdf([text("A typed cover page that is readable."), { scanned: true, padBytes: 8 * MB }]);
    expect(await extractText(mixed, "application/pdf", heavy.service)).toMatchObject({ status: "searchable", method: "text", errorCode: "ocr_too_large", retry: false, ocrPages: 0 });
    expect(await extractText(buildPdf([{ scanned: true, padBytes: 8 * MB }]), "application/pdf", heavy.service)).toMatchObject({
      status: "not_searchable",
      errorCode: "ocr_too_large",
      retry: false,
    });
    expect(heavy.calls).toEqual([]);
  });
});
