// Attaching, previewing and downloading documents.

import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { GET as fileRoute } from "@/app/files/[token]/route";
import { issueDocumentLink, openDocumentLink } from "@/data/access/document-links";
import { listDocuments, STORAGE_FAILED_MESSAGE, uploadDocument } from "@/data/access/documents";
import { document, person, user } from "@/data/core/schema";
import { applicationDocument, applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { actorFor, addUser, auditEvents } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { RESUME, COVER, REFERENCE, WORD97, PNG, EXE, EXE_AS_PDF, people, samProfile, uploadOk, readAll, store, suiteHooks } from "./documents-setup";

describe("documents", () => {
  suiteHooks();

  it("migration 0006 (from an empty database): tables, media type and size checks, unique storage key", async () => {
    const journal = JSON.parse(await readFile("db/migrations/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    expect(journal.entries.map((e) => e.tag)).toContain("0006_documents");
    const { hm } = await people();
    const p = uuidv7();
    await getDb().insert(person).values({ id: p, name: "Sam" });
    const row = (over: Partial<typeof document.$inferInsert> = {}) => {
      const id = uuidv7();
      return { id, personId: p, storageKey: `documents/${id}`, fileName: "a.pdf", mediaType: "application/pdf" as const, sizeBytes: 10, sha256: "x", uploadedBy: hm.userId, ...over };
    };
    await getDb().insert(document).values(row());
    await expect(getDb().insert(document).values(row({ mediaType: "video/mp4" as never }))).rejects.toThrow();
    await expect(getDb().insert(document).values(row({ sizeBytes: 26_214_401 }))).rejects.toThrow();
    await expect(getDb().insert(document).values(row({ sizeBytes: 0 }))).rejects.toThrow();
    await getDb().insert(document).values(row({ sizeBytes: 26_214_400 }));
    await expect(getDb().insert(document).values(row({ storageKey: "documents/same" })).then(() => getDb().insert(document).values(row({ storageKey: "documents/same" })))).rejects.toThrow();
    const indexes = await getDb().execute<{ indexname: string }>(sql`select indexname from pg_indexes where tablename = 'application_document'`);
    expect(indexes.rows.map((r) => r.indexname)).toContain("application_document_application_id_idx");
  });

  it("E02-REQ-16, 17: three files attach as three documents with three document.uploaded events (no file names in details)", async () => {
    const { hm, applicationId } = await samProfile();
    for (const file of [RESUME, COVER, REFERENCE]) await uploadOk(hm, applicationId, file);

    const docs = await listDocuments(hm, applicationId);
    expect(docs.map((d) => d.fileName)).toEqual(["Resume.pdf", "Cover letter.docx", "Reference.pdf"]);
    expect(docs[1]).toMatchObject({ mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sizeBytes: COVER.bytes.byteLength });

    const rows = await getDb().select().from(document);
    const [app] = await getDb().select().from(applicationDocument).where(eq(applicationDocument.documentId, rows[0].id));
    expect(app.applicationId).toBe(applicationId);
    for (const r of rows) {
      expect(r.storageKey).toBe(`documents/${r.id}`);
      expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(r.uploadedBy).toBe(hm.userId);
    }
    expect(store.keys().sort()).toEqual(rows.map((r) => r.storageKey).sort());

    const uploaded = (await auditEvents()).filter((e) => e.action === "document.uploaded");
    expect(uploaded).toHaveLength(3);
    const [sam] = await getDb().select().from(person);
    expect(uploaded[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "document", recordId: rows[0].id });
    expect(uploaded[0].details).toEqual({ applicationId, personId: sam.id, mediaType: "application/pdf", sizeBytes: RESUME.bytes.byteLength });
    for (const e of uploaded) expect(JSON.stringify(e.details)).not.toContain(".pdf");

    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "document_added"));
    expect(history.map((h) => h.toValue).sort()).toEqual(["Cover letter.docx", "Reference.pdf", "Resume.pdf"]);
    expect(history.every((h) => h.actorUserId === hm.userId && rows.some((r) => r.id === h.subjectId))).toBe(true);
  });

  it("E02-REQ-20, 60: a mixed upload attaches the good files and refuses each bad one with its cause; Word 97 downloads", async () => {
    const { hm, applicationId } = await samProfile();
    const video = { name: "Interview.mov", bytes: new Uint8Array(60 * 1024 * 1024) };
    const results = [];
    for (const file of [RESUME, COVER, REFERENCE, video, EXE, EXE_AS_PDF, WORD97]) results.push(await uploadDocument(hm, applicationId, file));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false, false, false, true]);
    expect(results[3]).toMatchObject({ ok: false, error: { code: "file_refused", message: "Larger than the 25 MB limit.", details: { reason: "too_large" } } });
    expect(results[4]).toMatchObject({ ok: false, error: { code: "file_refused", details: { reason: "type" } } });
    expect(results[5]).toMatchObject({ ok: false, error: { code: "file_refused", message: "The file isn't really a PDF.", details: { reason: "content" } } });
    expect(await getDb().select().from(document)).toHaveLength(4);
    expect(store.keys()).toHaveLength(4);

    const word = (await listDocuments(hm, applicationId)).find((d) => d.fileName === "Old letter.doc")!;
    expect(word.mediaType).toBe("application/msword");
    const link = await issueDocumentLink(hm, word.id, "attachment");
    if (!link.ok) throw new Error("no link");
    const opened = await openDocumentLink(link.data.url.slice("/files/".length));
    if (!opened.ok) throw new Error("not opened");
    expect(await readAll(opened.body)).toEqual(WORD97.bytes);
  });

  it("a .docx preview follows the PDF's permission check: staff who may not see the candidate get no link", async () => {
    const { hm, applicationId } = await samProfile();
    const word = await uploadOk(hm, applicationId, COVER);
    const staff = actorFor(await addUser({ email: "sol@example.org", name: "Sol Sexton", appRole: "staff" }));
    expect(await issueDocumentLink(staff, word.documentId, "inline")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await issueDocumentLink(null, word.documentId, "inline")).toMatchObject({ ok: false });
    expect((await auditEvents()).filter((e) => e.action === "document.previewed" && e.outcome === "allowed")).toHaveLength(0);
  });

  it("E02-REQ-59: storage refusing saves no record and shows the storage message", async () => {
    const { hm, applicationId } = await samProfile();
    const failing: FileStore = {
      put: async () => {
        throw new Error("R2 unavailable");
      },
      get: async () => null,
      delete: async () => {},
    };
    setFileStoreForTests(failing);
    expect(await uploadDocument(hm, applicationId, RESUME)).toEqual({ ok: false, error: { code: "storage_failed", message: STORAGE_FAILED_MESSAGE } });
    expect(await getDb().select().from(document)).toHaveLength(0);
    expect(await getDb().select().from(applicationDocument)).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "document.uploaded")).toHaveLength(0);
  });

  it("a database failure after storing deletes the stored object (unknown application; actor deactivated mid-upload)", async () => {
    const { hm, applicationId } = await samProfile();
    expect(await uploadDocument(hm, uuidv7(), RESUME)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(store.keys()).toHaveLength(0);

    const deactivating: FileStore = {
      ...store,
      put: async (key, body, meta) => {
        await store.put(key, body, meta);
        await getDb().update(user).set({ active: false }).where(eq(user.id, hm.userId));
      },
    };
    setFileStoreForTests(deactivating);
    expect(await uploadDocument(hm, applicationId, RESUME)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(store.keys()).toHaveLength(0);
    expect(await getDb().select().from(document)).toHaveLength(0);
  });

  it("E02-REQ-18, 19: preview and download links: events first, /files/<token>, streamed for 300 seconds, then 410", async () => {
    const { hm, applicationId } = await samProfile();
    const pdf = await uploadOk(hm, applicationId, RESUME);
    const png = await uploadOk(hm, applicationId, PNG);
    const t0 = new Date();

    const preview = await issueDocumentLink(hm, pdf.documentId, "inline", t0);
    expect(preview).toMatchObject({ ok: true, data: { url: expect.stringMatching(/^\/files\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/) } });
    if (!preview.ok) return;
    expect(preview.data.expiresAt.getTime() - Math.floor(t0.getTime() / 1000) * 1000).toBe(300_000);
    const token = preview.data.url.slice("/files/".length);

    const inline = await fileRoute(new Request(`${TEST_BASE_URL}${preview.data.url}`), { params: Promise.resolve({ token }) });
    expect(inline.status).toBe(200);
    expect(new Uint8Array(await inline.arrayBuffer())).toEqual(RESUME.bytes);
    expect(Object.fromEntries(inline.headers)).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="Resume.pdf"; filename*=UTF-8''Resume.pdf`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    // Design choice 2: an inline PDF drops the CSP sandbox so every browser's PDF viewer renders it;
    // an inline image and every attachment keep it.
    expect(inline.headers.get("content-security-policy")).toBeNull();

    const pngLink = await issueDocumentLink(hm, png.documentId, "inline", t0);
    const download = await issueDocumentLink(hm, pdf.documentId, "attachment", t0);
    if (!pngLink.ok || !download.ok) throw new Error("no link");
    const img = await fileRoute(new Request(`${TEST_BASE_URL}${pngLink.data.url}`), { params: Promise.resolve({ token: pngLink.data.url.slice(7) }) });
    expect(img.headers.get("content-type")).toBe("image/png");
    expect(img.headers.get("content-security-policy")).toBe("sandbox");
    const attachment = await fileRoute(new Request(`${TEST_BASE_URL}${download.data.url}`), { params: Promise.resolve({ token: download.data.url.slice(7) }) });
    expect(attachment.headers.get("content-disposition")).toMatch(/^attachment; /);
    expect(attachment.headers.get("content-type")).toBe("application/pdf");
    expect(attachment.headers.get("content-security-policy")).toBe("sandbox");

    // t+0 streams; t+301 s is gone.
    expect((await openDocumentLink(token, t0)).ok).toBe(true);
    expect(await openDocumentLink(token, new Date(t0.getTime() + 301_000))).toMatchObject({ ok: false, status: 410 });

    const events = (await auditEvents()).filter((e) => e.action.startsWith("document.") && e.action !== "document.uploaded");
    expect(events.map((e) => `${e.action}:${e.recordId}`)).toEqual([
      `document.previewed:${pdf.documentId}`,
      `document.previewed:${png.documentId}`,
      `document.downloaded:${pdf.documentId}`,
    ]);
    expect(events[0].details).toMatchObject({ applicationId, mediaType: "application/pdf", disposition: "inline" });
  });

  it("acceptance: an altered token is refused; no page or response names an R2 host or the bucket", async () => {
    const { hm, applicationId } = await samProfile();
    const pdf = await uploadOk(hm, applicationId, RESUME);
    const link = await issueDocumentLink(hm, pdf.documentId, "attachment");
    if (!link.ok) throw new Error("no link");
    const token = link.data.url.slice(7);
    const altered = token.slice(0, 5) + (token[5] === "a" ? "b" : "a") + token.slice(6);
    const refused = await fileRoute(new Request(`${TEST_BASE_URL}/files/${altered}`), { params: Promise.resolve({ token: altered }) });
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe("This link isn't valid.");

    const ok = await fileRoute(new Request(`${TEST_BASE_URL}/files/${token}`), { params: Promise.resolve({ token }) });
    const everything = [JSON.stringify(link), JSON.stringify([...ok.headers]), JSON.stringify(await listDocuments(hm, applicationId))].join(" ");
    expect(everything).not.toMatch(/r2\.cloudflarestorage|r2\.dev|hiring-dashboard-documents/);
  });

  it("a missing FILE_LINK_SECRET fails closed: no link and no event", async () => {
    const { hm, applicationId } = await samProfile();
    const pdf = await uploadOk(hm, applicationId, RESUME);
    const saved = process.env.FILE_LINK_SECRET;
    delete process.env.FILE_LINK_SECRET;
    try {
      await expect(issueDocumentLink(hm, pdf.documentId, "attachment")).rejects.toThrow("FILE_LINK_SECRET");
      // The file route fails closed too: a 500 with the private headers, no file.
      const response = await fileRoute(new Request(`${TEST_BASE_URL}/files/a.b`), { params: Promise.resolve({ token: "a.b" }) });
      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("content-security-policy")).toBe("sandbox");
    } finally {
      process.env.FILE_LINK_SECRET = saved;
    }
    expect((await auditEvents()).filter((e) => e.action === "document.downloaded")).toHaveLength(0);
  });
});
