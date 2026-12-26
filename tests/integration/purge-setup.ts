// Shared setup for the daily purge tests.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { loggedContact, message } from "@/data/comms/schema";
import { document, documentText } from "@/data/core/schema";
import { PURGE_STARTS_ON } from "@/data/hiring/retention";
import {
  applicantLink,
  application,
  applicationDocument,
  applicationFormAnswer,
  assessmentResult,
  candidateStep,
  candidateWriteup,
  applicationVote,
  committeeFeedback,
  legalHold,
  note,
  noteMention,
  role,
  safeguardCheck,
  shareLink,
  shareLinkApplication,
  shareLinkViewer,
  stepSubmission,
} from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

/**
 * Story 6.7 (E06-REQ-11..14, 15a, INV-6, INV-9): the daily purge, against the
 * real database. Seeds hold only made-up test data.
 */

export const DECIDED = new Date("2025-06-01T12:00:00Z");

export const AFTER = new Date("2027-03-01T09:00:00Z");

// past every 2025 purge date (floored at 2027-02-01)
export const BEFORE = new Date(PURGE_STARTS_ON.getTime() - 60_000);

export let store: ReturnType<typeof memoryFileStore>;

export async function setupStaff() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  return { hm };
}

export async function personOf(applicationId: string) {
  const [row] = await getDb().select().from(application).where(eq(application.id, applicationId));
  return row.personId;
}

/** Closes the role (Closed, `closed_at` = DECIDED) and gives its applications an outcome. */
export async function endRole(hm: UserActor, roleId: string, closedAt: Date = DECIDED) {
  await getDb().update(role).set({ status: "closed", attachmentCount: 0, closedAt, closedBy: hm.userId }).where(eq(role.id, roleId));
  await getDb()
    .update(application)
    .set({ outcome: "declined", outcomeReason: "Closed", decidedAt: closedAt })
    .where(sql`${application.roleId} = ${roleId} and ${application.outcome} is null`);
}

/** A stored document linked to the application, with its text and file. */
export async function addDocument(applicationId: string, personId: string) {
  const id = uuidv7();
  const storageKey = `documents/${id}`;
  await store.put(storageKey, new TextEncoder().encode("resume"), { contentType: "application/pdf", size: 6 });
  await getDb().insert(document).values({ id, personId, storageKey, fileName: "Resume.pdf", mediaType: "application/pdf", sizeBytes: 6, sha256: "x" });
  await getDb().insert(documentText).values({ documentId: id, status: "searchable", method: "text", body: "resume text" });
  await getDb().insert(applicationDocument).values({ documentId: id, applicationId });
  return { id, storageKey };
}

/** One row in every applicant table for `applicationId` (beyond what adding the candidate wrote). */
export async function seedEverything(hm: UserActor, roleId: string, applicationId: string) {
  const personId = await personOf(applicationId);
  const db = getDb();
  const resume = await addDocument(applicationId, personId);
  const report = await addDocument(applicationId, personId);
  const noteId = uuidv7();
  await db.insert(note).values({ id: noteId, applicationId, authorUserId: hm.userId, body: "Strong preacher" });
  // Epic 16 story 7: a reply and a mention in it go with the application.
  const replyId = uuidv7();
  await db.insert(note).values({ id: replyId, applicationId, parentId: noteId, authorUserId: hm.userId, body: "Agreed" });
  await db.insert(noteMention).values({ noteId: replyId, userId: hm.userId, applicationId });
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
export async function rowsHolding(ids: string[]): Promise<Record<string, number>> {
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

export const purgedEvents = async () => (await auditEvents()).filter((e) => e.action === "record.purged");

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });

  afterEach(() => {
    setFileStoreForTests(null);
    vi.restoreAllMocks();
  });
}
