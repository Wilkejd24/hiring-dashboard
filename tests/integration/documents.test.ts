import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { POST as uploadRoute } from "@/app/applications/[applicationId]/documents/route";
import { GET as fileRoute } from "@/app/files/[token]/route";
import { getApplication } from "@/data/access/candidates";
import { issueDocumentLink, openDocumentLink } from "@/data/access/document-links";
import {
  listDocuments,
  removeDocument,
  STORAGE_FAILED_MESSAGE,
  uploadDocument,
} from "@/data/access/documents";
import { getRole } from "@/data/access/roles";
import { documentMediaTypes } from "@/data/core/document-types";
import { dispositions } from "@/data/core/file-link";
import { document, person, user } from "@/data/core/schema";
import { applicationDocument, applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const enc = (text: string) => new TextEncoder().encode(text);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
};

const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const RESUME = { name: "Resume.pdf", bytes: PDF };
const COVER = { name: "Cover letter.docx", bytes: join(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), enc("word/document.xml")) };
const REFERENCE = { name: "Reference.pdf", bytes: join(PDF, enc("reference")) };
const WORD97 = { name: "Old letter.doc", bytes: new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]) };
const PNG = { name: "Certificate photo.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) };
const EXE = { name: "setup.exe", bytes: join(enc("MZ"), new Uint8Array(64)) };
const EXE_AS_PDF = { name: "Resume (2).pdf", bytes: EXE.bytes };

/** Every value an audit detail may hold besides ids and counts (AD-15). */
const ENUMS = new Set<string>([...documentMediaTypes, ...dispositions, "added", "imported", "applied", "open", "draft"]);

async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

async function samProfile() {
  const who = await people();
  const role = await openRole(who.hm);
  const applicationId = await addCandidateOk(who.hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { ...who, role, applicationId };
}

async function uploadOk(actor: Parameters<typeof uploadDocument>[0], applicationId: string, file: { name: string; bytes: Uint8Array }) {
  const result = await uploadDocument(actor, applicationId, file);
  if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
  return result.data;
}

async function readAll(stream: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

let store: ReturnType<typeof memoryFileStore>;

describe("documents", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => setFileStoreForTests(null));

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

  it("E02-REQ-53, 61: removing hides the document and lowers the count; the row and object stay; removing again is not found", async () => {
    const { hm, role, applicationId } = await samProfile();
    const first = await uploadOk(hm, applicationId, RESUME);
    await uploadOk(hm, applicationId, COVER);
    const duplicate = await uploadOk(hm, applicationId, { ...RESUME, name: "Resume copy.pdf" });
    expect((await getRole(hm, role.id))!.documentCounts).toEqual({ [applicationId]: 3 });
    const link = await issueDocumentLink(hm, duplicate.documentId, "attachment");
    if (!link.ok) throw new Error("no link");

    expect(await removeDocument(hm, duplicate.documentId)).toEqual({ ok: true, data: { documentId: duplicate.documentId, applicationId } });
    expect((await listDocuments(hm, applicationId)).map((d) => d.id)).toEqual([first.documentId, expect.any(String)]);
    expect((await getRole(hm, role.id))!.documentCounts).toEqual({ [applicationId]: 2 });
    const [row] = await getDb().select().from(document).where(eq(document.id, duplicate.documentId));
    expect(row).toMatchObject({ removedBy: hm.userId, removedAt: expect.any(Date) });
    expect(store.keys()).toContain(`documents/${duplicate.documentId}`);

    const [removedEvent] = (await auditEvents()).filter((e) => e.action === "document.removed");
    expect(removedEvent).toMatchObject({ outcome: "allowed", recordId: duplicate.documentId });
    expect(removedEvent.details).toEqual({ applicationId, personId: row.personId, mediaType: "application/pdf", sizeBytes: RESUME.bytes.byteLength });
    const [history] = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "document_removed"));
    expect(history).toMatchObject({ applicationId, fromValue: "Resume copy.pdf", subjectId: duplicate.documentId, actorUserId: hm.userId });
    // E02-REQ-32: the profile history shows both entries with the file name.
    const profile = (await getApplication(hm, applicationId))!;
    expect(profile.history.filter((h) => h.kind === "document_removed")).toEqual([expect.objectContaining({ from: "Resume copy.pdf", to: null, actorUserId: hm.userId })]);
    expect(profile.history.filter((h) => h.kind === "document_added").map((h) => h.to).sort()).toEqual(["Cover letter.docx", "Resume copy.pdf", "Resume.pdf"]);

    // A link issued before the removal stops working; no new link is issued.
    expect(await openDocumentLink(link.data.url.slice(7))).toMatchObject({ ok: false, status: 404 });
    expect(await issueDocumentLink(hm, duplicate.documentId, "inline")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await removeDocument(hm, duplicate.documentId)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await removeDocument(hm, "not-a-uuid")).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("replace: the new file takes the old one's place; the old one is removed like any removal; history and audit record it", async () => {
    const { hm, applicationId } = await samProfile();
    const resume = await uploadOk(hm, applicationId, RESUME);
    await uploadOk(hm, applicationId, COVER);
    const oldLink = await issueDocumentLink(hm, resume.documentId, "inline");
    if (!oldLink.ok) throw new Error("no link");

    const replaced = await uploadDocument(hm, applicationId, REFERENCE, resume.documentId);
    if (!replaced.ok) throw new Error(JSON.stringify(replaced));
    const newId = replaced.data.documentId;

    // Still first, so it is the resume on the profile.
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName)).toEqual(["Reference.pdf", "Cover letter.docx"]);
    expect(await openDocumentLink(oldLink.data.url.slice("/files/".length))).toMatchObject({ ok: false, status: 404 });
    expect(await issueDocumentLink(hm, resume.documentId, "inline")).toMatchObject({ ok: false, error: { code: "not_found" } });
    const [old] = await getDb().select().from(document).where(eq(document.id, resume.documentId));
    expect(old.removedBy).toBe(hm.userId);
    expect(old.removedAt).not.toBeNull();

    const app = await getApplication(hm, applicationId);
    if (!app) throw new Error("no application");
    const entry = app.history.find((h) => h.replacedResume);
    expect(entry).toMatchObject({ kind: "document_added", from: "Resume.pdf", to: "Reference.pdf", reason: null, actorUserId: hm.userId });

    const events = (await auditEvents()).filter((e) => e.action === "document.replaced");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordId: resume.documentId });
    expect(events[0].details).toMatchObject({ applicationId, replacedWithDocumentId: newId });
    expect(JSON.stringify(events[0].details)).not.toContain(".pdf");
  });

  it("replace: a refused or failed file, a gone document, another application's document or an interviewer changes nothing", async () => {
    const { hm, interviewer, role, applicationId } = await samProfile();
    const resume = await uploadOk(hm, applicationId, RESUME);
    const other = await addCandidateOk(hm, role.id, { name: "Jo Park", email: "jo@example.org" });
    const stored = store.keys();
    const unchanged = async () => {
      expect((await listDocuments(hm, applicationId)).map((d) => d.id)).toEqual([resume.documentId]);
      expect(store.keys()).toEqual(stored);
    };

    expect(await uploadDocument(hm, applicationId, EXE_AS_PDF, resume.documentId)).toMatchObject({ ok: false, error: { code: "file_refused" } });
    await unchanged();
    expect(await uploadDocument(hm, other, REFERENCE, resume.documentId)).toMatchObject({ ok: false, error: { code: "not_found" } });
    await unchanged();
    expect(await uploadDocument(hm, applicationId, REFERENCE, uuidv7())).toMatchObject({ ok: false, error: { code: "not_found" } });
    await unchanged();
    expect(await uploadDocument(interviewer, applicationId, REFERENCE, resume.documentId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await unchanged();
    setFileStoreForTests({
      ...store,
      put: async () => {
        throw new Error("R2 unavailable");
      },
    });
    expect(await uploadDocument(hm, applicationId, REFERENCE, resume.documentId)).toMatchObject({ ok: false, error: { code: "storage_failed" } });
    setFileStoreForTests(store);
    await unchanged();
  });

  it("E02-REQ-43: an interviewer's upload and removal are refused and recorded; the interviewer can list and download", async () => {
    const { hm, interviewer, applicationId } = await samProfile();
    const pdf = await uploadOk(hm, applicationId, RESUME);

    expect(await uploadDocument(interviewer, applicationId, REFERENCE)).toEqual({
      ok: false,
      error: { code: "forbidden", message: "Only the hiring manager can do that." },
    });
    expect(await removeDocument(interviewer, pdf.documentId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(store.keys()).toHaveLength(1);
    expect(await listDocuments(hm, applicationId)).toHaveLength(1);

    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refusals.map((e) => `${e.action}:${e.actorUserId}:${e.recordId}`)).toEqual([
      `document.uploaded:${interviewer.userId}:${applicationId}`,
      `document.removed:${interviewer.userId}:${pdf.documentId}`,
    ]);
    expect(refusals[0].details).toEqual({ permission: "document.manage" });

    expect((await listDocuments(interviewer, applicationId)).map((d) => d.fileName)).toEqual(["Resume.pdf"]);
    expect(await issueDocumentLink(interviewer, pdf.documentId, "attachment")).toMatchObject({ ok: true });
    const [downloaded] = (await auditEvents()).filter((e) => e.action === "document.downloaded");
    expect(downloaded).toMatchObject({ actorUserId: interviewer.userId, outcome: "allowed" });
  });

  it("E02-REQ-50, 42: an admin uploads, previews, downloads and removes, each recorded", async () => {
    const { admin, applicationId } = await samProfile();
    const doc = await uploadOk(admin, applicationId, RESUME);
    expect(await issueDocumentLink(admin, doc.documentId, "inline")).toMatchObject({ ok: true });
    expect(await issueDocumentLink(admin, doc.documentId, "attachment")).toMatchObject({ ok: true });
    expect(await removeDocument(admin, doc.documentId)).toMatchObject({ ok: true });
    const mine = (await auditEvents()).filter((e) => e.actorUserId === admin.userId && e.action.startsWith("document."));
    expect(mine.map((e) => `${e.action}:${e.outcome}`)).toEqual([
      "document.uploaded:allowed",
      "document.previewed:allowed",
      "document.downloaded:allowed",
      "document.removed:allowed",
    ]);
  });

  it("listing a profile's documents records no event of its own; a signed-out list is refused and recorded", async () => {
    const { hm, applicationId } = await samProfile();
    await uploadOk(hm, applicationId, RESUME);
    const before = (await auditEvents()).length;
    await getApplication(hm, applicationId);
    await listDocuments(hm, applicationId);
    const added = (await auditEvents()).slice(before);
    expect(added.map((e) => e.action)).toEqual(["application.viewed"]);
    await expect(listDocuments(null, applicationId)).rejects.toThrow();
    expect((await auditEvents()).at(-1)).toMatchObject({ outcome: "refused", actorUserId: null });
  });

  it("AD-15: every document event's details hold only ids, enum values and counts", async () => {
    const { hm, interviewer, applicationId } = await samProfile();
    const doc = await uploadOk(hm, applicationId, { name: "Sam Rivera — private résumé.pdf", bytes: PDF });
    await issueDocumentLink(interviewer, doc.documentId, "inline");
    await issueDocumentLink(hm, doc.documentId, "attachment");
    await uploadDocument(interviewer, applicationId, RESUME);
    await removeDocument(hm, doc.documentId);
    const events = (await auditEvents()).filter((e) => e.action.startsWith("document."));
    expect(events.length).toBe(5);
    for (const e of events) {
      expect(nonIdDetails(e.details, new Set([...ENUMS, "document.manage"])), e.action).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Sam|résumé|\.pdf/);
    }
  });
});

describe("upload route (POST /applications/<id>/documents)", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => setFileStoreForTests(null));

  /** Posts as a browser does: a multipart body with its Content-Length. */
  const post = async (applicationId: string, headers: Record<string, string>, files: { name: string; bytes: Uint8Array }[]) => {
    const form = new FormData();
    for (const f of files) form.append("file", new File([f.bytes as Uint8Array<ArrayBuffer>], f.name));
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    return uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", "content-type": encoded.headers.get("content-type")!, "content-length": String(body.byteLength), ...headers },
        body,
      }),
      { params: Promise.resolve({ applicationId }) },
    );
  };

  it("same-origin, signed in, one file: stores it and answers the JSON result", async () => {
    const { hm, applicationId } = await samProfile();
    const cookie = await signIn("hm@example.org");

    const crossSite = await post(applicationId, { cookie, origin: "https://evil.example" }, [RESUME]);
    expect(crossSite.status).toBe(403);
    const noSession = await post(applicationId, { origin: TEST_BASE_URL }, [RESUME]);
    expect(noSession.status).toBe(401);
    const chunked = await uploadRoute(
      new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
        method: "POST",
        headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL },
        body: new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(8)), c.close()) }),
        duplex: "half",
      } as RequestInit),
      { params: Promise.resolve({ applicationId }) },
    );
    expect(chunked.status).toBe(411);
    const two = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME, COVER]);
    expect(two.status).toBe(400);
    expect(await getDb().select().from(document)).toHaveLength(0);

    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, data: { applicationId, fileName: "Resume.pdf", mediaType: "application/pdf" } });
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName)).toEqual(["Resume.pdf"]);

    const refused = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [EXE_AS_PDF]);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ ok: false, error: { code: "file_refused", message: "The file isn't really a PDF." } });
  });

  it("an interviewer's upload through the route is refused (403) and recorded", async () => {
    const { interviewer, applicationId } = await samProfile();
    const cookie = await signIn("chad@example.org");
    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused" && e.action === "document.uploaded");
    expect(refusals).toMatchObject([{ actorUserId: interviewer.userId, recordId: applicationId }]);
    expect(store.keys()).toHaveLength(0);
  });

  it("E02-REQ-43, F-R4: an interviewer's oversize, length-less or malformed upload is refused (403) before the body is read, one refusal each", async () => {
    const { interviewer, applicationId } = await samProfile();
    const chad = await signIn("chad@example.org");
    const hmCookie = await signIn("hm@example.org");
    const send = (cookie: string, headers: Record<string, string>, body: BodyInit) =>
      uploadRoute(
        new Request(`${TEST_BASE_URL}/applications/${applicationId}/documents`, {
          method: "POST",
          headers: { host: "localhost:3000", cookie, origin: TEST_BASE_URL, ...headers },
          body,
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({ applicationId }) },
      );
    const refusals = async () => (await auditEvents()).filter((e) => e.outcome === "refused");
    const oversize = { "content-length": String(30 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" };
    const stream = () => new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(8)), c.close()) });
    const garbage = enc("not a multipart body");
    const badForm = { "content-length": String(garbage.byteLength), "content-type": "multipart/form-data; boundary=x" };

    const cases: [string, Record<string, string>, () => BodyInit][] = [
      ["oversize", oversize, () => "x"],
      ["no length", {}, stream],
      ["bad form", badForm, () => garbage],
    ];
    for (const [what, headers, body] of cases) {
      const before = (await refusals()).length;
      const response = await send(chad, headers, body());
      expect(response.status, what).toBe(403);
      expect(await response.json(), what).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
      const added = (await refusals()).slice(before);
      expect(added, what).toMatchObject([{ action: "document.uploaded", actorUserId: interviewer.userId, recordType: "application", recordId: applicationId }]);
    }

    // INV-9: the hiring manager's transport problems answer as before and record nothing.
    const before = (await auditEvents()).length;
    expect((await send(hmCookie, oversize, "x")).status).toBe(413);
    expect((await send(hmCookie, {}, stream())).status).toBe(411);
    expect((await send(hmCookie, badForm, garbage)).status).toBe(400);
    expect(await auditEvents()).toHaveLength(before);
    expect(store.keys()).toHaveLength(0);
  });

  it("storage refusing answers 503 with the storage message", async () => {
    const { applicationId } = await samProfile();
    const cookie = await signIn("hm@example.org");
    setFileStoreForTests({ put: async () => Promise.reject(new Error("down")), get: async () => null, delete: async () => {} });
    const response = await post(applicationId, { cookie, origin: TEST_BASE_URL }, [RESUME]);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "storage_failed", message: STORAGE_FAILED_MESSAGE } });
  });
});
