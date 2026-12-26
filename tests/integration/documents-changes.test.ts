// Removing and replacing documents, and who may.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { issueDocumentLink, openDocumentLink } from "@/data/access/document-links";
import { listDocuments, removeDocument, uploadDocument } from "@/data/access/documents";
import { getRole } from "@/data/access/roles";
import { document } from "@/data/core/schema";
import { applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { setFileStoreForTests } from "@/data/platform/files";
import { addCandidateOk, auditEvents, nonIdDetails } from "./helpers";
import { PDF, RESUME, COVER, REFERENCE, EXE_AS_PDF, ENUMS, samProfile, uploadOk, store, suiteHooks } from "./documents-setup";

describe("documents", () => {
  suiteHooks();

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
