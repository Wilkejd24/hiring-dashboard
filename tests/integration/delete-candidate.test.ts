import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { UserActor } from "@/data/access";
import { archiveCandidate, deleteCandidate, getApplication } from "@/data/access/candidates";
import { placeLegalHold } from "@/data/access/records";
import { loggedContact, message } from "@/data/comms/schema";
import { document, documentText, person } from "@/data/core/schema";
import {
  applicantLink,
  application,
  applicationDocument,
  applicationFormAnswer,
  applicationVote,
  assessmentResult,
  candidateStep,
  candidateWriteup,
  committeeFeedback,
  legalHold,
  note,
  safeguardCheck,
  shareLink,
  shareLinkApplication,
  shareLinkViewer,
  stepSubmission,
  storageDeletion,
} from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";

/**
 * Story 6.11 part 2 (E06-REQ-34..37, INV-9): an admin deletes an applicant
 * added by mistake permanently, reusing the purge's deletion (story 6.7).
 * Seeds hold only made-up test data.
 */

const DECIDED = new Date("2025-06-01T12:00:00Z");
let store: ReturnType<typeof memoryFileStore>;

async function personOf(applicationId: string) {
  const [row] = await getDb().select().from(application).where(eq(application.id, applicationId));
  return row.personId;
}

/** A stored document linked to the application, with its text and file. */
async function addDocument(applicationId: string, personId: string) {
  const id = uuidv7();
  const storageKey = `documents/${id}`;
  await store.put(storageKey, new TextEncoder().encode("resume"), { contentType: "application/pdf", size: 6 });
  await getDb().insert(document).values({ id, personId, storageKey, fileName: "Resume.pdf", mediaType: "application/pdf", sizeBytes: 6, sha256: "x" });
  await getDb().insert(documentText).values({ documentId: id, status: "searchable", method: "text", body: "resume text" });
  await getDb().insert(applicationDocument).values({ documentId: id, applicationId });
  return { id, storageKey };
}

/** One row in every applicant table for `applicationId` (beyond what adding the candidate wrote). */
async function seedEverything(hm: UserActor, roleId: string, applicationId: string) {
  const personId = await personOf(applicationId);
  const db = getDb();
  const resume = await addDocument(applicationId, personId);
  const report = await addDocument(applicationId, personId);
  await db.insert(note).values({ id: uuidv7(), applicationId, authorUserId: hm.userId, body: "Strong preacher" });
  await db.insert(candidateWriteup).values({ applicationId, summary: "s", strengths: "s", concerns: "c", questions: "q", version: 1, updatedBy: hm.userId });
  await db.insert(applicantLink).values({ id: uuidv7(), applicationId, tokenHash: uuidv7() });
  await db.insert(committeeFeedback).values({ id: uuidv7(), applicationId, receivedOn: "2025-05-02", source: "Committee chair", body: "Warm and clear", recordedBy: hm.userId, updatedBy: hm.userId });
  await db.insert(applicationVote).values({ id: uuidv7(), applicationId, body: "committee", outcome: "recommended", decidedOn: "2025-05-03", note: "Unanimous", recordedBy: hm.userId });
  await db.insert(message).values({
    id: uuidv7(),
    applicationId,
    kind: "update",
    toEmail: "sam@example.org",
    subject: "Hello",
    body: "Hi Sam",
    status: "sent",
    sentAt: DECIDED,
    idempotencyKey: uuidv7(),
    sentBy: hm.userId,
  });
  await db.insert(loggedContact).values({ id: uuidv7(), applicationId, contactedOn: "2025-05-01", way: "phone", note: "Called", loggedBy: hm.userId });
  await db.insert(safeguardCheck).values({ applicationId, item: "background_check", state: "cleared", setBy: hm.userId });
  await db.insert(applicationFormAnswer).values({ applicationId, content: [{ questionId: uuidv7(), label: "Why?", answer: "Because" }] });
  const stepRowId = uuidv7();
  await db.insert(candidateStep).values({ id: stepRowId, applicationId, stepId: uuidv7(), kind: "questionnaire", status: "completed", sentAt: DECIDED, completedAt: DECIDED });
  await db.insert(stepSubmission).values({ id: uuidv7(), candidateStepId: stepRowId, applicationId, content: { kind: "questionnaire", answers: [] }, submittedAt: DECIDED });
  await db.insert(assessmentResult).values({
    id: uuidv7(),
    applicationId,
    assessment: "disc",
    fields: {} as never,
    documentId: report.id,
    source: "staff",
    recordedBy: hm.userId,
    recordedAt: DECIDED,
  });
  const linkId = uuidv7();
  await db.insert(shareLink).values({ id: linkId, roleId, label: "Committee", tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
  await db.insert(shareLinkApplication).values({ shareLinkId: linkId, roleId, applicationId, addedBy: hm.userId });
  await db.insert(shareLinkViewer).values({ id: uuidv7(), shareLinkId: linkId, name: "Elder Jones" });
  await db.insert(legalHold).values({ id: uuidv7(), personId, reason: "Old dispute", placedBy: hm.userId, releasedBy: hm.userId, releasedAt: DECIDED });
  return { personId, linkId, keys: [resume.storageKey, report.storageKey], documentIds: [resume.id, report.id] };
}

/** Every row in any table whose id, application_id, person_id, document_id or share_link_id column holds one of `ids`. */
async function rowsHolding(ids: string[]): Promise<Record<string, number>> {
  const columns = await ownerDb().execute<{ table_name: string; column_name: string }>(sql`
    select table_name, column_name from information_schema.columns
    where table_schema = 'public' and data_type = 'uuid'
      and column_name in ('id', 'application_id', 'person_id', 'document_id', 'share_link_id', 'candidate_step_id')`);
  const found: Record<string, number> = {};
  for (const c of columns.rows) {
    const result = await ownerDb().execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(c.table_name)} where ${sql.identifier(c.column_name)} in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`,
    );
    if (result.rows[0].n > 0) found[`${c.table_name}.${c.column_name}`] = result.rows[0].n;
  }
  return found;
}

async function setup() {
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const roleA = await openRole(hm, "Organist");
  const roleB = await openRole(hm, "Youth Pastor");
  const spam = await addCandidateOk(hm, roleA.id, { name: "Spam Sender", email: "spam@example.org" });
  const spamB = await addCandidateOk(hm, roleB.id, { name: "Spam Sender", email: "spam@example.org" });
  const kim = await addCandidateOk(hm, roleA.id, { name: "Kim Lee", email: "kim@example.org" });
  const seeded = await seedEverything(hm, roleA.id, spam);
  const seededB = await seedEverything(hm, roleB.id, spamB);
  const kimSeeded = await seedEverything(hm, roleA.id, kim);
  return { admin, hm, chad, roleA, roleB, spam, spamB, kim, seeded, seededB, kimSeeded };
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);
const keyRows = () => getDb().select().from(storageDeletion);

describe("delete an applicant permanently (story 6.11 part 2)", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => setFileStoreForTests(null));

  it("E06-REQ-34, 36: deletes every row and stored file of the person; another candidate is untouched; one counts-only event", async () => {
    const { admin, spam, spamB, kim, seeded, seededB, kimSeeded } = await setup();
    const eventsBefore = await auditEvents();

    const result = await deleteCandidate(admin, spam, { confirmName: "  spam   sender " });
    expect(result).toEqual({ ok: true, data: { applicationCount: 2, filesDeleted: 4, filesPending: 0 } });

    const ids = [spam, spamB, seeded.personId, ...seeded.documentIds, ...seededB.documentIds];
    expect(await rowsHolding(ids)).toEqual({});
    for (const key of [...seeded.keys, ...seededB.keys]) expect(store.keys()).not.toContain(key);
    expect(await keyRows()).toEqual([]);

    // Kim keeps everything.
    expect(store.keys().sort()).toEqual([...kimSeeded.keys].sort());
    expect(await rowsHolding([kim])).toMatchObject({ "application.id": 1, "note.application_id": 1, "message.application_id": 1 });
    expect(await getApplication(admin, kim)).not.toBeNull();

    const [event] = await events("candidate.deleted");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordType: "person", recordId: seeded.personId });
    expect(event.occurredAt).toBeInstanceOf(Date);
    const details = event.details as { applicationCount: number; rows: Record<string, number>; filesQueued: number };
    expect(details.applicationCount).toBe(2);
    expect(details.filesQueued).toBe(4);
    expect(details.rows).toMatchObject({ application: 2, person: 1, note: 2, message: 2, document: 4, document_text: 4, candidate_step: 2, legal_hold: 2 });
    expect(nonIdDetails(details as unknown as Record<string, unknown>, new Set())).toEqual([]);
    const text = JSON.stringify(event);
    for (const secret of ["Spam", "spam@example.org", "Resume.pdf"]) expect(text).not.toContain(secret);

    // Every earlier event stays as it was.
    const after = await auditEvents();
    expect(after.slice(0, eventsBefore.length)).toEqual(eventsBefore);
    // Only the delete and the read of Kim's profile above were added.
    expect(after.slice(eventsBefore.length).map((e) => e.action)).toEqual(["candidate.deleted", "application.viewed"]);
  });

  it("E06-REQ-34: an archived person can be deleted too", async () => {
    const { admin, hm, spam } = await setup();
    await archiveCandidate(hm, spam);
    expect(await deleteCandidate(admin, spam, { confirmName: "Spam Sender" })).toMatchObject({ ok: true });
  });

  it("E06-REQ-34: a wrong name is refused and nothing is deleted", async () => {
    const { admin, spam, seeded } = await setup();
    for (const confirmName of ["Spam", "Kim Lee", "", undefined]) {
      const result = await deleteCandidate(admin, spam, confirmName === undefined ? {} : { confirmName });
      expect(result).toMatchObject({ ok: false, error: { code: "name_mismatch", fields: { confirmName: expect.any(String) } } });
    }
    expect(await getDb().select().from(person).where(eq(person.id, seeded.personId))).toHaveLength(1);
    expect(store.keys()).toEqual(expect.arrayContaining(seeded.keys));
    expect(await events("candidate.deleted")).toEqual([]);
  });

  it("E06-REQ-35: refused while a hold covers the person or one of their roles; the refusal is recorded; released holds don't block", async () => {
    const { admin, hm, roleB, spam, seeded } = await setup();
    for (const target of [
      { scope: "person", targetId: seeded.personId },
      { scope: "role", targetId: roleB.id },
    ]) {
      const placed = await placeLegalHold(hm, { ...target, reason: "Dispute" });
      if (!placed.ok) throw new Error("hold");
      const result = await deleteCandidate(admin, spam, { confirmName: "Spam Sender" });
      expect(result).toMatchObject({ ok: false, error: { code: "forbidden", message: expect.stringContaining("legal hold") } });
      expect(await getDb().select().from(person).where(eq(person.id, seeded.personId))).toHaveLength(1);
      expect(await getDb().select().from(application).where(eq(application.personId, seeded.personId))).toHaveLength(2);
      expect(store.keys()).toEqual(expect.arrayContaining(seeded.keys));
      await getDb().update(legalHold).set({ releasedAt: new Date(), releasedBy: hm.userId }).where(eq(legalHold.id, placed.data.holdId));
    }
    const refused = await events("candidate.deleted");
    expect(refused.map((e) => [e.outcome, (e.details as { rule?: string }).rule])).toEqual([
      ["refused", "legal_hold"],
      ["refused", "legal_hold"],
    ]);
    expect(await deleteCandidate(admin, spam, { confirmName: "Spam Sender" })).toMatchObject({ ok: true });
  });

  it("E06-REQ-37: hiring managers and interviewers are refused, each refusal recorded, nothing deleted", async () => {
    const { hm, chad, spam, seeded } = await setup();
    for (const who of [hm, chad] as UserActor[]) {
      expect(await deleteCandidate(who, spam, { confirmName: "Spam Sender" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    const refused = await events("candidate.deleted");
    expect(refused.map((e) => [e.outcome, e.actorUserId, e.recordType, e.recordId])).toEqual([
      ["refused", hm.userId, "application", spam],
      ["refused", chad.userId, "application", spam],
    ]);
    expect(await getDb().select().from(person).where(eq(person.id, seeded.personId))).toHaveLength(1);
  });

  it("E06-REQ-34, 15a: a stored file that fails to delete stays queued for the daily purge", async () => {
    const { admin, spam, seeded, seededB } = await setup();
    const failing: FileStore = { ...store, delete: async () => Promise.reject(Object.assign(new Error("boom"), { code: "R2_DOWN" })) };
    setFileStoreForTests(failing);
    expect(await deleteCandidate(admin, spam, { confirmName: "Spam Sender" })).toEqual({ ok: true, data: { applicationCount: 2, filesDeleted: 0, filesPending: 4 } });
    expect((await keyRows()).map((r) => r.storageKey).sort()).toEqual([...seeded.keys, ...seededB.keys].sort());
    expect((await keyRows()).every((r) => r.attempts === 1)).toBe(true);
  });

  it("unknown applications are not found, with no allowed event", async () => {
    const { admin } = await setup();
    expect(await deleteCandidate(admin, uuidv7(), { confirmName: "x" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await deleteCandidate(admin, "nope", { confirmName: "x" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await events("candidate.deleted")).filter((e) => e.outcome === "allowed")).toEqual([]);
    expect(await ownerDb().execute(sql`select 1`)).toBeTruthy();
  });

  it("full review 4: a stored file this delete queued is deleted right away even when its document row named another person", async () => {
    const { admin, spam, kim } = await setup();
    const kimPerson = await personOf(kim);
    // A document filed under Kim but linked only to Spam's application: the delete removes it, so its file goes now.
    const stray = await addDocument(spam, kimPerson);
    expect(await deleteCandidate(admin, spam, { confirmName: "Spam Sender" })).toMatchObject({ ok: true, data: { filesPending: 0 } });
    expect(store.keys()).not.toContain(stray.storageKey);
    expect(await keyRows()).toEqual([]);
  });
});
