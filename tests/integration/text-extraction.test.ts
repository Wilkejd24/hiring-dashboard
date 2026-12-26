import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { POST as sweepRoute, GET as sweepRouteGet } from "@/app/internal/text-sweep/route";
import { POST as uploadRoute } from "@/app/applications/[applicationId]/documents/route";
import { issueDocumentLink } from "@/data/access/document-links"; import { listDocuments, removeDocument, uploadDocument } from "@/data/access/documents";
import { extractDocumentText, sweepPendingText } from "@/data/access/text-extraction";
import { signFileLink } from "@/data/core/file-link";
import { signJobToken, verifyJobToken } from "@/data/core/job-token";
import { document, documentText, person } from "@/data/core/schema";
import { capUtf8, extractText, MAX_BODY_BYTES, MAX_DOCX_GROWTH_BYTES } from "@/data/core/text-extraction";
import { claimForExtractionTx, claimSweepBatchTx } from "@/data/hiring/document-text";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { OcrError, setOcrServiceForTests, visionOcrService, type OcrService } from "@/data/platform/ocr";
import { buildDocx } from "@/tests/fixtures/docx";
import { buildPdf, type PdfPage } from "@/tests/fixtures/pdf";
import { recordedVisionResponse, replayFetch } from "@/tests/fixtures/vision";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase, signIn, ownerDb } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const text = (line: string): PdfPage => ({ text: line });
const scan: PdfPage = { scanned: true };
const SIX_MINUTES = 6 * 60 * 1000;
const later = (ms = SIX_MINUTES) => new Date(Date.now() + ms);

const TEXT_PDF = buildPdf([text("Sam Rivera resume. Fluent in Spanish and English; led bilingual youth retreats.")]);
const WORD = buildDocx("Cover letter\nI coordinated the summer camp kitchen for six seasons.");
const SCANNED_LETTER = buildPdf([scan, scan]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const WORD97 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);

/** Pages of a PDF as unpdf reads them (each page's short text identifies it). */
async function pdfPageTexts(pdf: Uint8Array): Promise<string[]> {
  const unpdf = await import("unpdf");
  const doc = await unpdf.getDocumentProxy(new Uint8Array(pdf));
  return (await unpdf.extractText(doc, { mergePages: false })).text;
}

/**
 * An OCR fake that records each call's PDF and pages, and answers for page k
 * "Scanned page k: <that page's own short text> …", so tests can tell which
 * original page each answer came from.
 */
function fakeOcr(opts: { fail?: boolean } = {}) {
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
async function replayedVision() {
  const replay = replayFetch(await recordedVisionResponse());
  return { service: visionOcrService("test-only-vision-key", replay.fetchImpl), calls: replay.calls };
}

async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  return { hm };
}

async function samProfile() {
  const { hm } = await people();
  const role = await openRole(hm);
  const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, role, applicationId };
}

async function upload(actor: Parameters<typeof uploadDocument>[0], applicationId: string, name: string, bytes: Uint8Array) {
  const result = await uploadDocument(actor, applicationId, { name, bytes });
  if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
  return result.data.documentId;
}

async function textRow(documentId: string) {
  const [row] = await getDb().select().from(documentText).where(eq(documentText.documentId, documentId));
  return row;
}

async function extractedEvents() {
  return (await auditEvents()).filter((e) => e.action === "document.text_extracted");
}

let store: ReturnType<typeof memoryFileStore>;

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

  it("claims: the upload path claims only attempts 0; the sweep only rows untouched for 5 minutes; removed documents never", async () => {
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Resume.pdf", TEXT_PDF);
    const now = new Date();
    expect(await getDb().transaction((tx) => claimForExtractionTx(tx, id, now))).toMatchObject({ documentId: id, attempts: 1 });
    expect(await getDb().transaction((tx) => claimForExtractionTx(tx, id, now))).toBeNull();
    expect(await getDb().transaction((tx) => claimSweepBatchTx(tx, new Date(now.getTime() + 60_000)))).toEqual([]);
    expect(await getDb().transaction((tx) => claimSweepBatchTx(tx, new Date(now.getTime() + SIX_MINUTES)))).toHaveLength(1);

    const removedId = await upload(hm, applicationId, "Duplicate.pdf", TEXT_PDF);
    expect((await removeDocument(hm, removedId)).ok).toBe(true);
    expect(await extractDocumentText(removedId)).toBeNull();
    // The sweep takes the first row again (claimed above, never saved) but never the removed one.
    expect((await sweepPendingText(later(2 * SIX_MINUTES))).map((r) => r.documentId)).toEqual([id]);
    expect(await textRow(removedId)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("backfill: the sweep extracts at most 5 pending documents last touched over 5 minutes ago per run", async () => {
    const { hm, applicationId } = await samProfile();
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push(await upload(hm, applicationId, `Letter ${i}.txt`, new TextEncoder().encode(`Letter number ${i} about the youth choir.`)));
    expect(await sweepPendingText(new Date())).toEqual([]); // fresh rows are left to the upload path
    const first = await sweepPendingText(later());
    expect(first).toHaveLength(5);
    expect(first.every((s) => s.status === "searchable")).toBe(true);
    const second = await sweepPendingText(later());
    expect(second).toHaveLength(2);
    const rows = await getDb().select().from(documentText);
    expect(rows.every((r) => r.status === "searchable" && r.method === "text")).toBe(true);
  });

  it("the upload route answers before extraction runs, and extraction never changes its result", async () => {
    const { hm, applicationId } = await samProfile();
    void hm;
    const cookie = await signIn("hm@example.org");
    const tasks: AfterResponseTask[] = [];
    setAfterResponseForTests((task) => tasks.push(task));
    const form = new FormData();
    form.append("file", new File([TEXT_PDF as Uint8Array<ArrayBuffer>], "Resume.pdf"));
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    const response = await uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL, "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength) },
        body,
      }),
      { params: Promise.resolve({ applicationId }) },
    );
    expect(response.status).toBe(200);
    const result = (await response.json()) as { ok: true; data: { documentId: string } };
    expect(result.ok).toBe(true);
    // Answered; extraction is scheduled but has not run.
    expect(tasks).toHaveLength(1);
    expect(await textRow(result.data.documentId)).toMatchObject({ status: "pending", attempts: 0 });

    // Even a failing extraction leaves the saved document as it was.
    setFileStoreForTests({ ...store, get: async () => Promise.reject(new Error("R2 down")) });
    await tasks[0]();
    setFileStoreForTests(store);
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName)).toEqual(["Resume.pdf"]);
    expect(await textRow(result.data.documentId)).toMatchObject({ status: "pending", attempts: 1 });

    // A refused upload schedules nothing.
    const refusedForm = new FormData();
    refusedForm.append("file", new File([new Uint8Array([1, 2, 3])], "setup.exe"));
    const refusedEncoded = new Response(refusedForm);
    const refusedBody = await refusedEncoded.arrayBuffer();
    const refused = await uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL, "content-type": refusedEncoded.headers.get("content-type")!, "content-length": String(refusedBody.byteLength) },
        body: refusedBody,
      }),
      { params: Promise.resolve({ applicationId }) },
    );
    expect(refused.status).toBe(422);
    expect(tasks).toHaveLength(1);
  });

  it("bodies: text is capped at 1,000,000 UTF-8 bytes and the highlight markers U+E000 and U+E001 are stripped", async () => {
    const marked = await extractText(new TextEncoder().encode("beforemarkedafter"), "text/plain", null);
    expect(marked.body).toBe("beforemarkedafter");
    const long = "é".repeat(MAX_BODY_BYTES); // 2 bytes each
    const capped = await extractText(new TextEncoder().encode(long), "text/plain", null);
    expect(new TextEncoder().encode(capped.body!).byteLength).toBeLessThanOrEqual(MAX_BODY_BYTES);
    expect(capped.body!.length).toBe(MAX_BODY_BYTES / 2);
    expect(capUtf8("aé", 2)).toBe("a"); // never splits a character
    expect(await extractText(new TextEncoder().encode("   \n  "), "text/plain", null)).toMatchObject({ status: "not_searchable", errorCode: "no_text", retry: false });
    expect(await extractText(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]), DOCX_TYPE, null)).toMatchObject({ status: "not_searchable", errorCode: "parse_failed", retry: true });
    // A positive list: a type added later (.odt in story 2.4) is not searchable.
    expect(await extractText(new Uint8Array([0x50, 0x4b, 3, 4]), "application/vnd.oasis.opendocument.text", null)).toMatchObject({
      status: "not_searchable",
      errorCode: "unsupported_type",
      retry: false,
    });
  });
});

describe("the text sweep route and its job token", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
    setOcrServiceForTests(null);
  });
  afterEach(() => {
    setFileStoreForTests(null);
    setOcrServiceForTests(undefined);
  });

  const post = (authorization?: string) =>
    sweepRoute(new Request(`${TEST_BASE_URL}/internal/text-sweep`, { method: "POST", headers: authorization ? { authorization } : {} }));

  /** A pending row last touched 10 minutes ago, so a real sweep would take it. */
  async function stalePending() {
    const { hm, applicationId } = await samProfile();
    const id = await upload(hm, applicationId, "Letter.txt", new TextEncoder().encode("A letter about the youth choir."));
    await getDb()
      .update(documentText)
      .set({ updatedAt: new Date(Date.now() - 10 * 60 * 1000) })
      .where(eq(documentText.documentId, id));
    return id;
  }

  it("a missing, malformed, expired, forged or file-link token gets 404 and runs nothing", async () => {
    const id = await stalePending();
    const secret = process.env.FILE_LINK_SECRET;
    const expired = await signJobToken("text_sweep", new Date(Date.now() - 61_000));
    const forged = await signJobToken("text_sweep", new Date(), "another-secret-that-is-at-least-32-characters-long");
    const fileLink = (await signFileLink({ d: id, disp: "attachment", u: uuidv7() }, new Date(), secret)).token;
    const valid = await signJobToken("text_sweep", new Date());
    const tampered = `${valid.split(".")[0]}x.${valid.split(".")[1]}`;
    for (const auth of [undefined, "Bearer", "Bearer not-a-token", `Bearer ${expired}`, `Bearer ${forged}`, `Bearer ${fileLink}`, `Bearer ${tampered}`, valid]) {
      const response = await post(auth);
      expect(response.status, String(auth)).toBe(404);
    }
    expect((await sweepRouteGet()).status).toBe(404);
    expect(await textRow(id)).toMatchObject({ status: "pending", attempts: 0 });
    expect(await extractedEvents()).toEqual([]);
  });

  it("a valid job token runs the sweep and answers counts only", async () => {
    const id = await stalePending();
    const response = await post(`Bearer ${await signJobToken("text_sweep", new Date())}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ extracted: 1, statuses: ["searchable"], intakeAttemptsPruned: 0 });
    expect(await textRow(id)).toMatchObject({ status: "searchable", attempts: 1 });
  });

  it("job tokens: 60 seconds, signed apart from file links, and a missing secret fails closed", async () => {
    const now = new Date();
    const token = await signJobToken("text_sweep", now);
    expect(await verifyJobToken(token, "text_sweep", now)).toBe(true);
    expect(await verifyJobToken(token, "text_sweep", new Date(now.getTime() + 59_000))).toBe(true);
    expect(await verifyJobToken(token, "text_sweep", new Date(now.getTime() + 60_000))).toBe(false);
    expect(await verifyJobToken(token, "text_sweep", now, "")).toBe(false);
    await expect(signJobToken("text_sweep", now, "short")).rejects.toThrow();
  });
});
