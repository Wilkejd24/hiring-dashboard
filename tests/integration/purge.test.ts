import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as purgeRouteGet, POST as purgeRoute } from "@/app/internal/purge/route";
import { runDailyPurge } from "@/src/access/purge";
import { getRecordsPage, placeLegalHold } from "@/src/access/records";
import type { UserActor } from "@/src/access";
import { loggedContact, message } from "@/src/comms/schema";
import { signJobToken } from "@/src/core/job-token";
import { document, documentText, person } from "@/src/core/schema";
import { deleteApplicationDataTx, deletePersonIfEmptyTx, PURGE_HANDLED_TABLES } from "@/src/hiring/purge-delete"; import { deleteEndedRoleShareLinksTx } from "@/src/hiring/purge-share-links"; import { dueForPurgeTx } from "@/src/hiring/purge";
import { PURGE_STARTS_ON } from "@/src/hiring/retention";
import {
  applicantLink,
  onboarding,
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
  purgeFailure,
  storageDeletion,
} from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/src/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";

/**
 * Story 6.7 (E06-REQ-11..14, 15a, INV-6, INV-9): the daily purge, against the
 * real database. Seeds hold only made-up test data.
 */

const DECIDED = new Date("2025-06-01T12:00:00Z");
const AFTER = new Date("2027-03-01T09:00:00Z"); // past every 2025 purge date (floored at 2027-02-01)
const BEFORE = new Date(PURGE_STARTS_ON.getTime() - 60_000);

let store: ReturnType<typeof memoryFileStore>;

async function setupStaff() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  return { hm };
}

async function personOf(applicationId: string) {
  const [row] = await getDb().select().from(application).where(eq(application.id, applicationId));
  return row.personId;
}

/** Closes the role (Closed, `closed_at` = DECIDED) and gives its applications an outcome. */
async function endRole(hm: UserActor, roleId: string, closedAt: Date = DECIDED) {
  await getDb().update(role).set({ status: "closed", attachmentCount: 0, closedAt, closedBy: hm.userId }).where(eq(role.id, roleId));
  await getDb()
    .update(application)
    .set({ outcome: "declined", outcomeReason: "Closed", decidedAt: closedAt })
    .where(sql`${application.roleId} = ${roleId} and ${application.outcome} is null`);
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

const purgedEvents = async () => (await auditEvents()).filter((e) => e.action === "record.purged");

describe("the daily purge", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => {
    setFileStoreForTests(null);
    vi.restoreAllMocks();
  });

  it("E06-REQ-12, 13, 14: deletes every row of a due application, its person and files; one record.purged with ids and counts only", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm, "Organist");
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const seeded = await seedEverything(hm, r.id, sam);
    await endRole(hm, r.id);
    const eventsBefore = (await auditEvents()).length;

    const run = await runDailyPurge(AFTER);
    expect(run).toMatchObject({ ran: true, applicationsPurged: 1, applicationsSkipped: 0, applicationsFailed: 0, peoplePurged: 1, documentsPurged: 2, filesDeleted: 2, filesPending: 0, shareLinksPurged: 1 });

    expect(await rowsHolding([sam, seeded.personId, seeded.linkId, ...seeded.documentIds])).toEqual({});
    expect(store.keys()).toEqual([]);
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    // The role and its setups stay (church records).
    expect(await getDb().select({ id: role.id }).from(role)).toEqual([{ id: r.id }]);

    // The audit log only grows.
    const after = await auditEvents();
    expect(after.length).toBeGreaterThan(eventsBefore);
    const [purged] = await purgedEvents();
    expect(purged).toMatchObject({ outcome: "allowed", actorUserId: null, recordType: "application", recordId: sam });
    expect(purged.details).toMatchObject({ actor: "system", applicationId: sam, roleId: r.id, personId: seeded.personId, personPurged: true, filesQueued: 2 });
    const rows = (purged.details as { rows: Record<string, number> }).rows;
    expect(rows).toMatchObject({
      application: 1,
      note: 2,
      note_mention: 1,
      candidate_writeup: 1,
      committee_feedback: 1,
      application_vote: 1,
      applicant_link: 1,
      message: 1,
      logged_contact: 1,
      safeguard_check: 1,
      application_form_answer: 1,
      candidate_step: 1,
      step_submission: 1,
      assessment_result: 1,
      application_document: 2,
      share_link_application: 1,
      document: 2,
      document_text: 2,
      legal_hold: 1,
      person: 1,
      share_link: 1,
      share_link_viewer: 1,
    });
    expect(rows.application_history).toBeGreaterThanOrEqual(1);
    expect(nonIdDetails(purged.details as Record<string, unknown>, new Set(["system"]))).toEqual([]);
    const text = JSON.stringify(after);
    for (const term of ["Sam", "sam@example.org", "Resume.pdf", "Strong preacher", "Elder Jones", "Old dispute", "Warm and clear", "Unanimous"]) expect(text).not.toContain(term);
    const [ran] = after.filter((e) => e.action === "purge.ran");
    expect(ran.details).toMatchObject({ actor: "system", applicationsPurged: 1, filesPending: 0 });

    // A second run finds nothing more.
    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 0 });
    expect(await purgedEvents()).toHaveLength(1);
  });

  it("E08-REQ-10, 13 (story 8.2): a purge run leaves a Hired application, its person and documents; a declined one in the same Filled role is purged", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm, "Organist");
    const hal = await addCandidateOk(hm, r.id, { name: "Hal Hired", email: "hal@example.org" });
    const dana = await addCandidateOk(hm, r.id, { name: "Dana Declined", email: "dana@example.org" });
    const halSeed = await seedEverything(hm, r.id, hal);
    await seedEverything(hm, r.id, dana);
    // Filled two years before the run: the hire, and the other candidate declined at close-out.
    await endRole(hm, r.id, DECIDED);
    await getDb().update(role).set({ status: "filled", attachmentCount: 1 }).where(eq(role.id, r.id));
    await getDb().update(application).set({ outcome: "hired", outcomeReason: "Great", decidedAt: DECIDED }).where(eq(application.id, hal));
    const filesBefore = store.keys().length;

    const page = await getRecordsPage(hm, AFTER);
    expect(page.due.map((x) => x.applicationId)).toEqual([dana]);
    expect(page.keptHiredCount).toBe(1);
    // INV-9: the Records page event carries counts only.
    const viewed = (await auditEvents()).filter((e) => e.action === "records.viewed").at(-1)!;
    expect(viewed.details).toEqual({ activeHoldCount: 0, dueCount: 1, keptHiredCount: 1 });

    const run = await runDailyPurge(AFTER);
    expect(run).toMatchObject({ applicationsPurged: 1, applicationsFailed: 0 });
    const kept = await rowsHolding([hal, halSeed.personId, ...halSeed.documentIds]);
    expect(kept).toMatchObject({ "application.id": 1, "person.id": 1, "document.id": 2, "note.application_id": 2, "message.application_id": 1, "application_vote.application_id": 1, "candidate_step.application_id": 1, "document_text.document_id": 2 });
    expect(await rowsHolding([dana])).toEqual({});
    expect(store.keys().length).toBe(filesBefore - 2); // only Dana's two files went
    for (const id of halSeed.documentIds) expect(store.keys()).toContain(`documents/${id}`);
    // Nothing more to do on the next run, and the role's share links stay while the hire remains.
    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 0 });
    expect(await getDb().select({ id: shareLink.id }).from(shareLink)).toHaveLength(2);
  });

  it("E06-REQ-11: nothing before PURGE_STARTS_ON, not even a run record", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    await seedEverything(hm, r.id, sam);
    await endRole(hm, r.id, new Date("2020-01-01T00:00:00Z"));
    const eventsBefore = (await auditEvents()).length;
    expect(await runDailyPurge(BEFORE)).toMatchObject({ ran: false, applicationsPurged: 0 });
    expect(await getDb().select({ id: application.id }).from(application)).toHaveLength(1);
    expect(await getDb().select({ id: applicantLink.id }).from(applicantLink)).toHaveLength(1);
    expect(store.keys()).toHaveLength(2);
    expect((await auditEvents()).length).toBe(eventsBefore);
  });

  it("E06-REQ-11: an application not yet due (role still open, or closed too recently) is kept", async () => {
    const { hm } = await setupStaff();
    const open = await openRole(hm, "Open role");
    await addCandidateOk(hm, open.id, { name: "Ana Open", email: "ana@example.org" });
    const recent = await openRole(hm, "Recent role");
    await addCandidateOk(hm, recent.id, { name: "Ben Recent", email: "ben@example.org" });
    await endRole(hm, recent.id, new Date("2026-06-01T00:00:00Z")); // due 2027-06-01
    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 0 });
    expect(await getDb().select({ id: application.id }).from(application)).toHaveLength(2);
  });

  it.each(["person", "role"] as const)("E06-REQ-08: a %s hold keeps the application and everything with it", async (scope) => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const seeded = await seedEverything(hm, r.id, sam);
    await endRole(hm, r.id);
    expect(await placeLegalHold(hm, { scope, targetId: scope === "person" ? seeded.personId : r.id, reason: "Dispute" })).toMatchObject({ ok: true });
    const before = await rowsHolding([sam, seeded.personId, seeded.linkId, ...seeded.documentIds]);

    // The exact query the purge selects and re-checks with leaves it out.
    expect(await getDb().transaction((tx) => dueForPurgeTx(tx, AFTER))).toEqual([]);
    expect(await getDb().transaction((tx) => dueForPurgeTx(tx, AFTER, { applicationId: sam, lock: true }))).toEqual([]);

    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 0, applicationsSkipped: 0 });
    expect(await rowsHolding([sam, seeded.personId, seeded.linkId, ...seeded.documentIds])).toEqual(before);
    expect(store.keys()).toHaveLength(2);
    expect(await purgedEvents()).toEqual([]);
  });

  it("E06-REQ-08: the selection query keeps held applications out when held and unheld ones share a role or a person", async () => {
    const { hm } = await setupStaff();
    const r1 = await openRole(hm, "Role one");
    const r2 = await openRole(hm, "Role two");
    const sam1 = await addCandidateOk(hm, r1.id, { name: "Sam Rivera", email: "sam@example.org" });
    const sam2 = await addCandidateOk(hm, r2.id, { name: "Sam Rivera", email: "sam@example.org" });
    const ana1 = await addCandidateOk(hm, r1.id, { name: "Ana Lee", email: "ana@example.org" });
    const ben2 = await addCandidateOk(hm, r2.id, { name: "Ben Ode", email: "ben@example.org" });
    await endRole(hm, r1.id);
    await endRole(hm, r2.id);
    const due = async () => (await getDb().transaction((tx) => dueForPurgeTx(tx, AFTER))).map((d) => d.applicationId).sort();
    expect(await due()).toEqual([sam1, sam2, ana1, ben2].sort());
    await placeLegalHold(hm, { scope: "person", targetId: await personOf(sam1), reason: "Dispute" });
    expect(await due()).toEqual([ana1, ben2].sort());
    await placeLegalHold(hm, { scope: "role", targetId: r1.id, reason: "Dispute" });
    expect(await due()).toEqual([ben2]);
  });

  it("E06-REQ-08: a hold placed after selection, before the delete, wins", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const seeded = await seedEverything(hm, r.id, sam);
    await endRole(hm, r.id);
    const run = await runDailyPurge(AFTER, {
      afterSelect: async (ids) => {
        expect(ids).toEqual([sam]);
        await placeLegalHold(hm, { scope: "person", targetId: seeded.personId, reason: "Late dispute" });
      },
    });
    expect(run).toMatchObject({ applicationsPurged: 0, applicationsSkipped: 1 });
    expect(await getDb().select({ id: application.id }).from(application)).toEqual([{ id: sam }]);
    expect(store.keys()).toHaveLength(2);
    expect(await purgedEvents()).toEqual([]);
  });

  it("E06-REQ-08: a hold still being placed when the purge reaches the application wins (the purge waits for it)", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    await endRole(hm, r.id);

    let inserted!: () => void;
    const holdInserted = new Promise<void>((resolve) => (inserted = resolve));
    let commit!: () => void;
    const gate = new Promise<void>((resolve) => (commit = resolve));
    const holdTx = ownerDb().transaction(async (tx) => {
      await tx.insert(legalHold).values({ id: uuidv7(), roleId: r.id, reason: "In flight", placedBy: hm.userId });
      inserted();
      await gate;
    });
    await holdInserted;

    const purge = runDailyPurge(AFTER);
    // Wait until the purge is blocked on the hold's lock.
    for (let i = 0; i < 200; i++) {
      const waiting = await ownerDb().execute<{ n: number }>(
        // pg_locks, not pg_stat_activity's wait_event: an owner that isn't a superuser can't see another role's wait there.
        sql`select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and a.datname = current_database()`,
      );
      if (waiting.rows[0].n > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    commit();
    await holdTx;
    expect(await purge).toMatchObject({ applicationsPurged: 0, applicationsSkipped: 1 });
    expect(await getDb().select({ id: application.id }).from(application)).toEqual([{ id: sam }]);
  });

  it("E06-REQ-13: a person with another, live application keeps the person and that application's documents", async () => {
    const { hm } = await setupStaff();
    const old = await openRole(hm, "Old role");
    const live = await openRole(hm, "Live role");
    const oldApp = await addCandidateOk(hm, old.id, { name: "Sam Rivera", email: "sam@example.org" });
    const liveApp = await addCandidateOk(hm, live.id, { name: "Sam Rivera", email: "sam@example.org" });
    const personId = await personOf(oldApp);
    expect(await personOf(liveApp)).toBe(personId);
    const oldDoc = await addDocument(oldApp, personId);
    const liveDoc = await addDocument(liveApp, personId);
    await endRole(hm, old.id);

    const run = await runDailyPurge(AFTER);
    expect(run).toMatchObject({ applicationsPurged: 1, peoplePurged: 0, documentsPurged: 1, filesDeleted: 1 });
    expect(await getDb().select({ id: application.id }).from(application)).toEqual([{ id: liveApp }]);
    expect(await getDb().select({ id: person.id }).from(person)).toEqual([{ id: personId }]);
    expect((await getDb().select({ id: document.id }).from(document)).map((d) => d.id)).toEqual([liveDoc.id]);
    expect(await getDb().select({ id: documentText.documentId }).from(documentText)).toEqual([{ id: liveDoc.id }]);
    expect(store.keys()).toEqual([liveDoc.storageKey]);
    expect(await rowsHolding([oldApp, oldDoc.id])).toEqual({});
    const [purged] = await purgedEvents();
    expect(purged.details).toMatchObject({ personPurged: false });
  });

  it("role records: an ended role with no application left loses its share links and viewers; the role stays", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const linkId = uuidv7();
    await getDb().insert(shareLink).values({ id: linkId, roleId: r.id, label: "Elders", tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
    await getDb().insert(shareLinkViewer).values({ id: uuidv7(), shareLinkId: linkId, name: "Elder Jones" });
    // A second ended role still with a live-dated application keeps its links.
    const other = await openRole(hm, "Other");
    await addCandidateOk(hm, other.id, { name: "Ana Lee", email: "ana@example.org" });
    const otherLink = uuidv7();
    await getDb().insert(shareLink).values({ id: otherLink, roleId: other.id, label: "Board", tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
    await endRole(hm, r.id);
    await endRole(hm, other.id, new Date("2026-12-01T00:00:00Z"));

    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 1, shareLinksPurged: 1 });
    expect(await rowsHolding([sam, linkId])).toEqual({});
    expect((await getDb().select({ id: shareLink.id }).from(shareLink)).map((l) => l.id)).toEqual([otherLink]);
    expect((await getDb().select({ id: role.id }).from(role)).map((x) => x.id).sort()).toEqual([r.id, other.id].sort());
  });

  it("role records: an ended role that never had an application loses its share links and viewers; a held or open one keeps them", async () => {
    const { hm } = await setupStaff();
    const ended = await openRole(hm, "Ended");
    const held = await openRole(hm, "Held");
    const open = await openRole(hm, "Open");
    const link = async (roleId: string) => {
      const id = uuidv7();
      await getDb().insert(shareLink).values({ id, roleId, label: "Elders", tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
      await getDb().insert(shareLinkViewer).values({ id: uuidv7(), shareLinkId: id, name: "Elder Jones" });
      return id;
    };
    const endedLink = await link(ended.id);
    const heldLink = await link(held.id);
    const openLink = await link(open.id);
    await endRole(hm, ended.id);
    await endRole(hm, held.id);
    await placeLegalHold(hm, { scope: "role", targetId: held.id, reason: "Dispute" });

    expect(await runDailyPurge(BEFORE)).toMatchObject({ ran: false, shareLinksPurged: 0 });
    expect(await runDailyPurge(AFTER)).toMatchObject({ shareLinksPurged: 1, applicationsPurged: 0 });
    expect((await getDb().select({ id: shareLink.id }).from(shareLink)).map((l) => l.id).sort()).toEqual([heldLink, openLink].sort());
    expect(await rowsHolding([endedLink])).toEqual({});
    const [event] = (await auditEvents()).filter((e) => e.action === "share_link.purged");
    expect(event).toMatchObject({ recordType: "role", recordId: ended.id, actorUserId: null });
    expect(event.details).toEqual({ roleId: ended.id, rows: { share_link_viewer: 1, share_link: 1 }, actor: "system" });
    expect(JSON.stringify(await auditEvents())).not.toContain("Elder Jones");
  });

  it("E06-REQ-15a: a failed file delete stays queued with its error code and is deleted on the next run", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const doc = await addDocument(sam, await personOf(sam));
    await endRole(hm, r.id);
    const failing: FileStore = {
      ...store,
      delete: async () => {
        throw Object.assign(new Error(`could not delete ${doc.storageKey} for sam@example.org`), { code: "R2_UNAVAILABLE" });
      },
    };
    setFileStoreForTests(failing);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 1, filesDeleted: 0, filesPending: 1 });
    expect(await getDb().select().from(storageDeletion)).toEqual([
      { storageKey: doc.storageKey, queuedAt: expect.any(Date), attempts: 1, lastErrorCode: "R2_UNAVAILABLE" },
    ]);
    expect(store.keys()).toEqual([doc.storageKey]);
    const page = await getRecordsPage(hm, AFTER);
    expect(page.purge.filesPending).toBe(1);
    expect(page.purge.lastRun).toMatchObject({ applicationsPurged: 1, filesPending: 1 });
    // The logs hold counts only.
    const logged = JSON.stringify([...error.mock.calls, ...info.mock.calls]);
    expect(logged).not.toContain("sam@example.org");
    expect(logged).not.toContain(doc.storageKey);

    setFileStoreForTests(store);
    expect(await runDailyPurge(AFTER)).toMatchObject({ applicationsPurged: 0, filesDeleted: 1, filesPending: 0 });
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    expect(store.keys()).toEqual([]);
  });

  it("deferred from Epic 4: prunes applicant links that can never work again, not live ones or held ones", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const live = await addCandidateOk(hm, r.id, { name: "Ana Live", email: "ana@example.org" });
    const recent = await addCandidateOk(hm, r.id, { name: "Ben Recent", email: "ben@example.org" });
    const old = await addCandidateOk(hm, r.id, { name: "Cy Old", email: "cy@example.org" });
    const held = await addCandidateOk(hm, r.id, { name: "Di Held", email: "di@example.org" });
    const db = getDb();
    const link = async (applicationId: string, replacedAt: Date | null = null) => {
      const id = uuidv7();
      await db.insert(applicantLink).values({ id, applicationId, tokenHash: uuidv7(), replacedAt });
      return id;
    };
    const liveLink = await link(live);
    const replaced = await link(live, new Date("2027-02-20T00:00:00Z"));
    const recentLink = await link(recent);
    const oldLink = await link(old);
    const heldLink = await link(held);
    const decide = (id: string, at: Date) => db.update(application).set({ outcome: "declined", outcomeReason: "No", decidedAt: at }).where(eq(application.id, id));
    await decide(recent, new Date(AFTER.getTime() - 29 * 86_400_000));
    await decide(old, new Date(AFTER.getTime() - 31 * 86_400_000));
    await decide(held, new Date(AFTER.getTime() - 31 * 86_400_000));
    await placeLegalHold(hm, { scope: "person", targetId: await personOf(held), reason: "Dispute" });

    expect(await runDailyPurge(AFTER)).toMatchObject({ applicantLinksPruned: 2, applicationsPurged: 0 });
    const left = (await db.select({ id: applicantLink.id }).from(applicantLink)).map((l) => l.id).sort();
    expect(left).toEqual([liveLink, recentLink, heldLink].sort());
    expect(left).not.toContain(replaced);
    expect(left).not.toContain(oldLink);
    const [pruned] = (await auditEvents()).filter((e) => e.action === "applicant_link.pruned");
    expect(pruned.details).toEqual({ count: 2, actor: "system" });
  });

  it("cleanup: a hired person's welcome link is kept until start date + 30 days, whatever the decision date; a cancelled or past one is pruned", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const db = getDb();
    const hire = async (name: string, startDate: string, status: string) => {
      const id = await addCandidateOk(hm, r.id, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });
      await db.update(application).set({ outcome: "hired", outcomeReason: "Vote", decidedAt: new Date(AFTER.getTime() - 90 * 86_400_000) }).where(eq(application.id, id));
      await db.insert(onboarding).values({ id: uuidv7(), applicationId: id, startDate, status, createdBy: hm.userId, ...(status === "cancelled" ? { cancelledAt: new Date(), cancelledBy: hm.userId, cancelReason: "Withdrew" } : {}) });
      const linkId = uuidv7();
      await db.insert(applicantLink).values({ id: linkId, applicationId: id, tokenHash: uuidv7() });
      return linkId;
    };
    const today = AFTER.toISOString().slice(0, 10);
    const day = (n: number) => new Date(AFTER.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const upcoming = await hire("Una Upcoming", day(10), "active");
    const lastDay = await hire("Lee Lastday", day(-30), "active");
    const pastEnd = await hire("Pia Past", day(-31), "active");
    const cancelled = await hire("Cal Cancelled", day(10), "cancelled");
    expect(today).toBeTruthy();
    await runDailyPurge(AFTER);
    const left = (await db.select({ id: applicantLink.id }).from(applicantLink)).map((l) => l.id);
    expect(left).toContain(upcoming);
    expect(left).toContain(lastDay);
    expect(left).not.toContain(pastEnd);
    expect(left).not.toContain(cancelled);
  });

  it("story 6.11's building blocks: deletePersonIfEmptyTx keeps a person with an application, and never deletes an active hold (the delete fails)", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
    const personId = await personOf(sam);
    await addDocument(sam, personId);
    expect(await getDb().transaction((tx) => deletePersonIfEmptyTx(tx, personId))).toEqual({ rows: {}, filesQueued: 0, deleted: false });
    await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Dispute" });
    await expect(
      getDb().transaction(async (tx) => {
        const app = await deleteApplicationDataTx(tx, sam);
        expect(app).toMatchObject({ personId, roleId: r.id, filesQueued: 1 });
        return deletePersonIfEmptyTx(tx, personId);
      }),
    ).rejects.toThrow();
    // Rolled back: everything is still there, nothing queued.
    expect(await getDb().select({ id: application.id }).from(application)).toEqual([{ id: sam }]);
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    expect(store.keys()).toHaveLength(1);
  });

  it("review fix: an application that fails is set aside for 7 days, so it cannot fill every batch; the others are purged in later batches of the same run", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const stuck = await addCandidateOk(hm, r.id, { name: "Sam Stuck", email: "sam@example.org" });
    await addCandidateOk(hm, r.id, { name: "Ana Lee", email: "ana@example.org" });
    await addCandidateOk(hm, r.id, { name: "Ben Ode", email: "ben@example.org" });
    await endRole(hm, r.id);
    // The stuck one is due first (oldest date), and a table the purge does not know references it.
    await getDb().update(application).set({ decidedAt: new Date("2024-01-01T00:00:00Z"), origin: "imported" }).where(eq(application.id, stuck));
    await ownerDb().execute(sql`create table purge_test_blocker (application_id uuid not null references application(id))`);
    try {
      await ownerDb().execute(sql`insert into purge_test_blocker values (${stuck}::uuid)`);
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "info").mockImplementation(() => {});

      const first = await runDailyPurge(AFTER, { batchSize: 1 });
      expect(first).toMatchObject({ applicationsPurged: 2, applicationsFailed: 1, applicationsSkipped: 0 });
      expect(await getDb().select({ id: application.id }).from(application)).toEqual([{ id: stuck }]);
      const [failure] = await getDb().select().from(purgeFailure);
      expect(failure).toMatchObject({ applicationId: stuck, failures: 1, lastErrorCode: "23503" });
      expect(error).toHaveBeenCalledWith("purge.failed", { where: "application", error: "DrizzleQueryError", code: "23503" });
      const page = await getRecordsPage(hm, AFTER);
      expect(page.purge.lastRun).toMatchObject({ applicationsPurged: 2, applicationsFailed: 1, applicationsSkipped: 0 });

      // The next day it is left alone (not even tried); a week later it is tried again.
      expect(await getDb().transaction((tx) => dueForPurgeTx(tx, new Date(AFTER.getTime() + 86_400_000)))).toEqual([]);
      expect(await runDailyPurge(new Date(AFTER.getTime() + 86_400_000))).toMatchObject({ applicationsPurged: 0, applicationsFailed: 0 });
      const weekLater = new Date(AFTER.getTime() + 8 * 86_400_000);
      expect(await runDailyPurge(weekLater)).toMatchObject({ applicationsPurged: 0, applicationsFailed: 1 });
      expect((await getDb().select().from(purgeFailure))[0]).toMatchObject({ failures: 2 });

      // Once nothing blocks it, it goes, and its failure row with it.
      await ownerDb().execute(sql`delete from purge_test_blocker`);
      expect(await runDailyPurge(new Date(weekLater.getTime() + 8 * 86_400_000))).toMatchObject({ applicationsPurged: 1, applicationsFailed: 0 });
      expect(await getDb().select().from(purgeFailure)).toEqual([]);
      expect(await getDb().select({ id: application.id }).from(application)).toEqual([]);
    } finally {
      await ownerDb().execute(sql`drop table if exists purge_test_blocker`);
    }
  });

  it("review fix: the file queue drains batch after batch in one run, fewest attempts first, each key tried once per run", async () => {
    const keys = Array.from({ length: 4 }, () => `documents/${uuidv7()}`);
    for (const key of keys) await store.put(key, new Uint8Array([1]), { contentType: "application/pdf", size: 1 });
    const [bad, ...good] = keys;
    // The bad key has failed before and is the oldest: it must not hold the head of the queue.
    await getDb().insert(storageDeletion).values({ storageKey: bad, queuedAt: new Date("2027-01-01T00:00:00Z"), attempts: 3, lastErrorCode: "Error" });
    for (const key of good) await getDb().insert(storageDeletion).values({ storageKey: key });
    const deletes: string[] = [];
    setFileStoreForTests({
      ...store,
      delete: async (key) => {
        deletes.push(key);
        if (key === bad) throw Object.assign(new Error("nope"), { code: "R2_UNAVAILABLE" });
        await store.delete(key);
      },
    });
    vi.spyOn(console, "info").mockImplementation(() => {});

    expect(await runDailyPurge(AFTER, { fileBatchSize: 1 })).toMatchObject({ filesDeleted: 3, filesPending: 1 });
    expect(deletes.slice(0, 3).sort()).toEqual([...good].sort());
    expect(deletes).toEqual([...deletes.slice(0, 3), bad]);
    expect(await getDb().select({ key: storageDeletion.storageKey, attempts: storageDeletion.attempts }).from(storageDeletion)).toEqual([{ key: bad, attempts: 4 }]);
    expect(store.keys()).toEqual([bad]);
  });

  it("review fix: deleteEndedRoleShareLinksTx (shared with story 6.11) deletes nothing while a role hold is active", async () => {
    const { hm } = await setupStaff();
    const r = await openRole(hm);
    const linkId = uuidv7();
    await getDb().insert(shareLink).values({ id: linkId, roleId: r.id, label: "Elders", tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
    await endRole(hm, r.id);
    await placeLegalHold(hm, { scope: "role", targetId: r.id, reason: "Dispute" });
    expect(await getDb().transaction((tx) => deleteEndedRoleShareLinksTx(tx, r.id))).toEqual({ rows: {}, filesQueued: 0 });
    expect(await getDb().select({ id: shareLink.id }).from(shareLink)).toEqual([{ id: linkId }]);
  });

  it("the Records page shows no run before the first one", async () => {
    const { hm } = await setupStaff();
    const page = await getRecordsPage(hm, AFTER);
    expect(page.purge).toEqual({ lastRun: null, filesPending: 0, retryDays: 7 });
  });
});

describe("the purge job route", () => {
  beforeEach(resetDatabase);

  it("404 without a valid purge token, and nothing runs", async () => {
    const now = new Date();
    const post = (authorization?: string) =>
      purgeRoute(new Request("https://scheduled.internal/internal/purge", { method: "POST", headers: authorization ? { authorization } : {} }));
    expect((await post()).status).toBe(404);
    expect((await post("Bearer nonsense")).status).toBe(404);
    expect((await post(`Bearer ${await signJobToken("text_sweep", now)}`)).status).toBe(404);
    expect((await post(`Bearer ${await signJobToken("purge", new Date(now.getTime() - 120_000))}`)).status).toBe(404);
    expect((await purgeRouteGet()).status).toBe(404);
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "purge.ran")).toEqual([]);
  });

  it("a valid purge token runs the purge and answers counts only", async () => {
    const response = await purgeRoute(
      new Request("https://scheduled.internal/internal/purge", { method: "POST", headers: { authorization: `Bearer ${await signJobToken("purge", new Date())}` } }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ["ran", "applicationsPurged", "applicationsSkipped", "applicationsFailed", "peoplePurged", "documentsPurged", "filesDeleted", "filesPending", "applicantLinksPruned", "shareLinksPurged"].sort(),
    );
    // Before PURGE_STARTS_ON (today, 2026) it does nothing; after it, it runs.
    expect(body.ran).toBe(Date.now() >= PURGE_STARTS_ON.getTime());
  });
});

describe("guard: every table that references applicant data is handled by the purge", () => {
  it("each table referencing application, person, document or share_link (directly or transitively) is in PURGE_HANDLED_TABLES", async () => {
    const result = await ownerDb().execute<{ tbl: string }>(sql`
      with recursive refs(oid) as (
        select c.conrelid from pg_constraint c
        where c.contype = 'f' and c.confrelid in ('public.application'::regclass, 'public.person'::regclass, 'public.document'::regclass, 'public.share_link'::regclass)
        union
        select c.conrelid from pg_constraint c join refs r on c.confrelid = r.oid where c.contype = 'f'
      )
      select distinct cl.relname as tbl from refs join pg_class cl on cl.oid = refs.oid order by 1`);
    const referencing = result.rows.map((r) => r.tbl);
    expect(referencing.length).toBeGreaterThan(10);
    const missing = [...referencing, "application", "person", "document", "share_link"].filter((t) => !PURGE_HANDLED_TABLES.includes(t));
    expect(missing, "tables the purge does not delete from; add them to src/hiring/purge-delete.ts").toEqual([]);
  });

  it("every handled table exists (no stale names)", async () => {
    const result = await ownerDb().execute<{ relname: string }>(
      sql`select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and relname in (${sql.join(
        PURGE_HANDLED_TABLES.map((t) => sql`${t}`),
        sql`, `,
      )})`,
    );
    expect(result.rows.map((r) => r.relname).sort()).toEqual([...PURGE_HANDLED_TABLES].sort());
  });

  it("no foreign key cascades: deletes stay explicit", async () => {
    const result = await ownerDb().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and confrelid in ('public.application'::regclass, 'public.person'::regclass, 'public.document'::regclass) and confdeltype <> 'a'`,
    );
    expect(result.rows[0].n).toBe(0);
  });
});

