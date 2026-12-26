import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { keepInMind, listKeepInMind, removeFromKeepInMind } from "@/data/access/keep-in-mind";
import { addToOtherRole, otherRoleOptions } from "@/data/access/other-role";
import { createRole } from "@/data/access/roles";
import { document, documentText, person } from "@/data/core/schema";
import { application, applicationDocument, applicationHistory, applicationFormAnswer, applicationVote, keepInMind as keepTable, note, role } from "@/data/hiring/schema";
import { deleteApplicationDataTx, deletePersonIfEmptyTx } from "@/data/hiring/purge-delete";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

/** Story 16.8: add to another role, and the keep-in-mind list. Made-up test data only. */

let store: ReturnType<typeof memoryFileStore>;

beforeEach(async () => {
  await resetDatabase();
  store = memoryFileStore();
  setFileStoreForTests(store);
});
afterEach(() => setFileStoreForTests(null));

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const organ = await openRole(hm, "Organist");
  const youth = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, organ.id, { name: "Sam Reed", email: "sam@example.org", source: "Referral" });
  const [app] = await getDb().select().from(application).where(eq(application.id, sam));
  const db = getDb();
  const documentId = uuidv7();
  await store.put(`documents/${documentId}`, new TextEncoder().encode("resume"), { contentType: "application/pdf", size: 6 });
  await db.insert(document).values({ id: documentId, personId: app.personId, storageKey: `documents/${documentId}`, fileName: "Resume.pdf", mediaType: "application/pdf", sizeBytes: 6, sha256: "x" });
  await db.insert(documentText).values({ documentId, status: "searchable", method: "text", body: "resume text" });
  await db.insert(applicationDocument).values({ documentId, applicationId: sam });
  await db.insert(applicationFormAnswer).values({ applicationId: sam, content: [{ questionId: uuidv7(), label: "Why?", answer: "Because" }] });
  await db.insert(note).values({ id: uuidv7(), applicationId: sam, authorUserId: hm.userId, body: "Plays well" });
  await db.insert(applicationVote).values({ id: uuidv7(), applicationId: sam, body: "committee", outcome: "recommended", decidedOn: "2025-05-03", recordedBy: hm.userId });
  return { hm, chad, organ, youth, sam, personId: app.personId, key: `documents/${documentId}` };
}

const rowOf = async (id: string) => (await getDb().select().from(application).where(eq(application.id, id)))[0];
const input = (roleId: string, more: Record<string, unknown> = {}) => ({ roleId, reason: "Better fit", files: true, answers: true, notes: true, endOriginal: false, ...more });

describe("add to another role", () => {
  it("copies what was ticked, with its own files, and leaves the original and its votes alone", async () => {
    const { hm, youth, sam, personId, key } = await setup();
    const added = await addToOtherRole(hm, sam, input(youth.id));
    if (!added.ok) throw new Error(added.error.message);
    const profile = await getApplication(hm, added.data.applicationId);
    expect(profile).toMatchObject({ person: { id: personId }, rating: null, outcome: null });
    expect(profile!.notes.map((n) => n.body)).toEqual(["Plays well"]);
    expect(profile!.formAnswers).toHaveLength(1);
    expect(profile!.votes.entries).toEqual([]);
    expect((await rowOf(added.data.applicationId)).source).toBe("Referral");
    expect((await rowOf(sam)).outcome).toBeNull();
    const copies = await getDb().select().from(applicationDocument).where(eq(applicationDocument.applicationId, added.data.applicationId));
    const [copy] = await getDb().select().from(document).where(eq(document.id, copies[0].documentId));
    expect(copy.storageKey).not.toBe(key);
    expect(await store.get(copy.storageKey)).not.toBeNull();
    for (const e of await auditEvents()) {
      if (e.action === "application.added_to_role") expect(nonIdDetails(e.details as Record<string, unknown>, new Set())).toEqual([]);
    }
  });

  it("copies nothing that was not ticked, and can end the original as withdrawn", async () => {
    const { hm, youth, sam } = await setup();
    const added = await addToOtherRole(hm, sam, input(youth.id, { files: false, answers: false, notes: false, endOriginal: true }));
    if (!added.ok) throw new Error(added.error.message);
    const profile = await getApplication(hm, added.data.applicationId);
    expect(profile!.notes).toEqual([]);
    expect(profile!.formAnswers).toBeNull();
    expect(await getDb().select().from(applicationDocument).where(eq(applicationDocument.applicationId, added.data.applicationId))).toEqual([]);
    expect((await rowOf(sam)).outcome).toBe("withdrew");
    expect((await auditEvents()).filter((e) => e.action === "application.withdrew")).toHaveLength(1);
  });

  it("refuses a role the person is already in, a filled role, and an interviewer", async () => {
    const { hm, chad, organ, youth, sam } = await setup();
    const first = await addToOtherRole(hm, sam, input(youth.id));
    if (!first.ok) throw new Error(first.error.message);
    const options = await otherRoleOptions(hm, sam);
    expect(options.ok && options.data.roles).toEqual([{ id: youth.id, title: "Youth Pastor", applicationId: first.data.applicationId }]);
    const files = store.keys().length;
    expect(await addToOtherRole(hm, sam, input(youth.id))).toMatchObject({ ok: false, error: { code: "duplicate_application" } });
    expect(await addToOtherRole(hm, sam, input(organ.id))).toMatchObject({ ok: false, error: { code: "duplicate_application" } });
    expect(store.keys()).toHaveLength(files);
    const draft = await createRole(hm, { title: "Janitor", worksWithMinors: false });
    if (!draft.ok) throw new Error(draft.error.message);
    expect(await addToOtherRole(hm, sam, input(draft.data.id))).toMatchObject({ ok: false, error: { code: "role_not_accepting" } });
    expect(await addToOtherRole(chad, sam, input(youth.id))).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("a limited role", () => {
  it("is not offered, not named on the list, and can't be added to by someone off its team", async () => {
    const { hm, youth, sam } = await setup();
    const added = await addToOtherRole(hm, sam, input(youth.id));
    if (!added.ok) throw new Error(added.error.message);
    await keepInMind(hm, sam, { note: "Later" });
    await getDb().update(role).set({ limitedToTeam: true }).where(eq(role.id, youth.id));
    const options = await otherRoleOptions(hm, sam);
    expect(options.ok && options.data.roles).toEqual([]);
    expect((await listKeepInMind(hm))[0].applications.map((a) => a.roleTitle)).toEqual(["Organist"]);
    // The hidden application is the open one: the list doesn't say that one is open.
    await getDb().update(application).set({ outcome: "withdrew", outcomeReason: "x", decidedAt: new Date() }).where(eq(application.id, sam));
    expect((await listKeepInMind(hm))[0].fate).toEqual({ kind: "undated" });
    const kim = await addCandidateOk(hm, (await openRole(hm, "Janitor")).id, { name: "Kim Lee" });
    expect(await addToOtherRole(hm, kim, input(youth.id))).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("history lines", () => {
  const reasonsOf = async (id: string) =>
    (await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, id))).map((h) => h.reason).filter(Boolean);
  const limit = (id: string) => getDb().update(role).set({ limitedToTeam: true, hiringLeadId: null }).where(eq(role.id, id));

  it("don't name a limited role to the other role's team", async () => {
    const { organ, youth, sam } = await setup();
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    await limit(organ.id);
    await limit(youth.id);
    const added = await addToOtherRole(admin, sam, input(youth.id, { endOriginal: true }));
    if (!added.ok) throw new Error(added.error.message);
    expect(await reasonsOf(added.data.applicationId)).toContain("From another role: Better fit");
    expect(await reasonsOf(sam)).toContain("Added to another role: Better fit");
    expect((await rowOf(sam)).outcomeReason).toBe("Added to another role: Better fit");
  });

  it("name the roles when neither is limited", async () => {
    const { hm, youth, sam } = await setup();
    const added = await addToOtherRole(hm, sam, input(youth.id, { endOriginal: true }));
    if (!added.ok) throw new Error(added.error.message);
    expect(await reasonsOf(added.data.applicationId)).toContain("From Organist: Better fit");
    expect(await reasonsOf(sam)).toContain("Added to Youth Pastor: Better fit");
  });
});

describe("keep in mind", () => {
  it("lists the person with a note and their record's fate, and removes them", async () => {
    const { hm, chad, sam, personId } = await setup();
    expect(await keepInMind(hm, sam, { note: " Ask again in spring " })).toMatchObject({ ok: true, data: { added: true } });
    expect(await keepInMind(hm, sam, { note: "Spring" })).toMatchObject({ ok: true, data: { added: false } });
    expect(await listKeepInMind(hm)).toMatchObject([{ personId, name: "Sam Reed", note: "Spring", fate: { kind: "application_open" } }]);
    expect((await getApplication(hm, sam))!.keptInMind).toEqual({ note: "Spring" });
    expect((await getApplication(chad, sam))!.keptInMind).toBeNull();
    await expect(listKeepInMind(chad)).rejects.toThrow();
    expect(await keepInMind(chad, sam, { note: "" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await removeFromKeepInMind(hm, personId)).toMatchObject({ ok: true, data: { removed: true } });
    expect(await listKeepInMind(hm)).toEqual([]);
  });

  it("leaves archived people off, and goes when the person's record is deleted", async () => {
    const { hm, sam, personId } = await setup();
    await keepInMind(hm, sam, { note: "" });
    await getDb().update(person).set({ archivedAt: new Date(), archivedBy: hm.userId }).where(eq(person.id, personId));
    expect(await listKeepInMind(hm)).toEqual([]);
    await getDb().transaction(async (tx) => {
      await deleteApplicationDataTx(tx, sam);
      await deletePersonIfEmptyTx(tx, personId);
    });
    expect(await getDb().select().from(keepTable)).toEqual([]);
    expect(await getDb().select().from(person).where(eq(person.id, personId))).toEqual([]);
  });
});
