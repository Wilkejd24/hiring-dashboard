import { unzipSync, strFromU8 } from "fflate";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { eraseDocument, listRemovedDocuments, removeDocument, uploadDocument } from "@/data/access/documents";
import { exportCandidate, exportSystem } from "@/data/access/exports";
import { placeLegalHold } from "@/data/access/records";
import { ERASE_HANDLED_TABLES } from "@/data/hiring/erase";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Made-up data only. */
const enc = (t: string) => new TextEncoder().encode(t);
const WRONG = { name: "Jordan Lee resume.pdf", bytes: enc("%PDF-1.4\nwrong person\n%%EOF\n") };
const RIGHT = { name: "Sam Rivera resume.pdf", bytes: enc("%PDF-1.4\nright person\n%%EOF\n") };

let store: ReturnType<typeof memoryFileStore>;

beforeEach(async () => {
  await resetDatabase();
  store = memoryFileStore();
  setFileStoreForTests(store);
});
afterEach(() => setFileStoreForTests(null));

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const first = await uploadDocument(hm, applicationId, WRONG);
  if (!first.ok) throw new Error("upload failed");
  return { hm, admin, role, applicationId, wrongId: first.data.documentId };
}

const rows = async (query: ReturnType<typeof sql>) => (await getDb().execute(query)).rows as Record<string, unknown>[];
/** Everything the database holds that could name or quote the erased file. */
const traces = async (documentId: string) => ({
  document: await rows(sql`select id from document where id = ${documentId}`),
  text: await rows(sql`select document_id from document_text where document_id = ${documentId}`),
  link: await rows(sql`select document_id from application_document where document_id = ${documentId}`),
  history: await rows(sql`select id from application_history where from_value like '%Jordan%' or to_value like '%Jordan%'`),
});
const NOTHING = { document: [], text: [], link: [], history: [] };

async function zipText(result: Awaited<ReturnType<typeof exportSystem>>) {
  if (!result.ok) throw new Error("export failed");
  const zip = unzipSync(new Uint8Array(await new Response(result.body).arrayBuffer()));
  return Object.entries(zip).map(([name, bytes]) => `${name}\n${strFromU8(bytes)}`).join("\n");
}

describe("erase for good", () => {
  it("is for admins only, and only for a removed or replaced file", async () => {
    const { hm, admin, applicationId, wrongId } = await setup();
    expect(await eraseDocument(admin, wrongId)).toMatchObject({ ok: false, error: { code: "not_removed" } });
    await removeDocument(hm, wrongId);
    expect(await eraseDocument(hm, wrongId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(listRemovedDocuments(hm, applicationId)).rejects.toThrow();
    expect((await listRemovedDocuments(admin, applicationId)).map((d) => d.fileName)).toEqual([WRONG.name]);
    expect(store.keys()).toContain(`documents/${wrongId}`);
  });

  it("deletes the file, its text, its row and its name, keeps one history line, and leaves it out of both exports", async () => {
    const { hm, admin, applicationId, wrongId } = await setup();
    const replaced = await uploadDocument(hm, applicationId, RIGHT, wrongId);
    expect(replaced.ok).toBe(true);
    await getDb().execute(sql`update document_text set status = 'searchable', body = 'Jordan Lee youth pastor' where document_id = ${wrongId}`);

    expect(await eraseDocument(admin, wrongId)).toEqual({ ok: true, data: { applicationId } });

    expect(await traces(wrongId)).toEqual(NOTHING);
    expect(store.keys()).not.toContain(`documents/${wrongId}`);
    expect(await rows(sql`select 1 from storage_deletion`)).toEqual([]);
    expect(await listRemovedDocuments(admin, applicationId)).toEqual([]);

    const profile = await getApplication(admin, applicationId);
    const history = profile!.history;
    expect(history.filter((h) => h.erasedDocument)).toEqual([expect.objectContaining({ actorName: "Ada Admin", from: null, to: null, reason: null })]);
    expect(history.find((h) => h.replacedResume)).toMatchObject({ from: "an erased file", to: RIGHT.name });

    const event = (await auditEvents()).find((e) => e.action === "document.erased" && e.outcome === "allowed")!;
    expect(event.recordId).toBe(wrongId);
    expect(Object.keys(event.details as object).sort()).toEqual(["applicationId", "personId"]);

    const [{ person_id: personId }] = await rows(sql`select person_id from application where id = ${applicationId}`);
    for (const text of [await zipText(await exportCandidate(admin, personId as string)), await zipText(await exportSystem(admin))]) {
      expect(text).not.toContain("Jordan");
      expect(text).not.toContain(wrongId + "-");
      expect(text).toContain(RIGHT.name);
    }
    expect(await eraseDocument(admin, wrongId)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("keeps a file whose delete failed queued for the purge to retry", async () => {
    const { hm, admin, wrongId } = await setup();
    await removeDocument(hm, wrongId);
    setFileStoreForTests({ ...store, delete: async () => Promise.reject(new Error("down")) });
    expect((await eraseDocument(admin, wrongId)).ok).toBe(true);
    expect(await rows(sql`select storage_key, attempts from storage_deletion`)).toEqual([{ storage_key: `documents/${wrongId}`, attempts: 1 }]);
  });

  it("is refused while a legal hold covers the candidate or the role", async () => {
    for (const scope of ["person", "role"] as const) {
      await resetDatabase();
      const { hm, admin, role, applicationId, wrongId } = await setup();
      await removeDocument(hm, wrongId);
      const [{ person_id: personId }] = await rows(sql`select person_id from application where id = ${applicationId}`);
      const held = await placeLegalHold(admin, { scope, targetId: scope === "person" ? personId : role.id, reason: "Made-up reason" });
      expect(held.ok).toBe(true);
      expect(await eraseDocument(admin, wrongId)).toMatchObject({ ok: false, error: { message: expect.stringContaining("legal hold") } });
      expect((await traces(wrongId)).document).toHaveLength(1);
      expect(store.keys()).toContain(`documents/${wrongId}`);
    }
  });

  it("is refused while a sent or waiting message has it; a cancelled message lets it go, and a reply stops listing it", async () => {
    const { hm, admin, applicationId, wrongId } = await setup();
    await removeDocument(hm, wrongId);
    const messageId = uuidv7();
    await getDb().execute(sql`insert into message (id, application_id, kind, to_email, subject, body, status, sent_by, idempotency_key, updated_at, sent_at)
      values (${messageId}, ${applicationId}, 'update', 'sam@example.org', 'Hi', 'Hi', 'sent', ${admin.userId}, ${uuidv7()}, now(), now())`);
    await getDb().execute(sql`insert into message_attachment (message_id, position, document_id, file_name, media_type, size_bytes)
      values (${messageId}, 0, ${wrongId}, ${WRONG.name}, 'application/pdf', 10)`);
    await getDb().execute(sql`insert into message_reply (id, application_id, provider_email_id, from_email, subject, body, files, received_at)
      values (${uuidv7()}, ${applicationId}, 'made-up-1', 'sam@example.org', 'Re', 'Hello',
        ${JSON.stringify([{ fileName: WRONG.name, sizeBytes: 10, documentId: wrongId }, { fileName: "keep.pdf", sizeBytes: 1, documentId: null, refused: "too big" }])}::jsonb, now())`);

    expect(await eraseDocument(admin, wrongId)).toMatchObject({ ok: false, error: { code: "in_use", message: expect.stringContaining("went out") } });
    await getDb().execute(sql`update message set status = 'scheduled', sent_at = null, send_after = now()`);
    expect(await eraseDocument(admin, wrongId)).toMatchObject({ ok: false, error: { code: "in_use", message: expect.stringContaining("Cancel") } });
    await getDb().execute(sql`update message set status = 'cancelled', send_after = null, cancel_reason = 'sender'`);
    expect((await eraseDocument(admin, wrongId)).ok).toBe(true);
    expect(await rows(sql`select 1 from message_attachment`)).toEqual([]);
    const [reply] = await rows(sql`select files from message_reply`);
    expect((reply.files as { fileName: string }[]).map((f) => f.fileName)).toEqual(["keep.pdf"]);
  });

  it("guard: every table that references a document is handled by the erase", async () => {
    const referencing = (await rows(sql`select distinct c.conrelid::regclass::text as tbl from pg_constraint c
      where c.contype = 'f' and c.confrelid = 'public.document'::regclass`)).map((r) => r.tbl);
    expect(referencing.filter((t) => !ERASE_HANDLED_TABLES.includes(t as string))).toEqual([]);
  });
});
