// Claims, the backfill, the upload route and the sweep.

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { POST as sweepRoute, GET as sweepRouteGet } from "@/app/internal/text-sweep/route";
import { POST as uploadRoute } from "@/app/applications/[applicationId]/documents/route";
import { listDocuments, removeDocument } from "@/data/access/documents";
import { extractDocumentText, sweepPendingText } from "@/data/access/text-extraction";
import { signFileLink } from "@/data/core/file-link";
import { signJobToken, verifyJobToken } from "@/data/core/job-token";
import { documentText } from "@/data/core/schema";
import { capUtf8, extractText, MAX_BODY_BYTES } from "@/data/core/text-extraction";
import { claimForExtractionTx, claimSweepBatchTx } from "@/data/hiring/document-text";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { DOCX_TYPE, SIX_MINUTES, later, TEXT_PDF, samProfile, upload, textRow, extractedEvents, store, suiteHooks, setStore } from "./text-extraction-setup";

describe("text extraction (story 2.5, AD-17)", () => {
  suiteHooks();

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
    setStore(memoryFileStore());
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
