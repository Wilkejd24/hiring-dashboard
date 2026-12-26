import { eq, sql } from "drizzle-orm";
import { unzipSync, strFromU8 } from "fflate";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/(staff)/records/export/candidates/[personId]/route";
import type { UserActor } from "@/data/access";
import { exportCandidate } from "@/data/access/exports";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/data/comms/schema";
import { document, documentText } from "@/data/core/schema";
import {
  applicantLink,
  application,
  applicationDocument,
  applicationFormAnswer,
  applicationHistory,
  applicationVote,
  assessmentResult,
  candidateStep,
  candidateWriteup,
  committeeFeedback,
  interview,
  interviewInterviewer,
  interviewSlot,
  interviewScorecard,
  todayLater,
  keepInMind,
  legalHold,
  note,
  noteMention,
  newHireDetails,
  onboarding,
  onboardingAnswer,
  onboardingTask,
  safeguardCheck,
  shareLink,
  shareLinkApplication,
  stepSubmission,
} from "@/data/hiring/schema";
import { sealDetails } from "@/data/hiring/new-hire-details-seal";
import { CANDIDATE_EXPORT_TABLE_NAMES, documentPath } from "@/data/records/candidate-export";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/**
 * Story 6.8 (E06-REQ-16, 17, 19..21, INV-1, INV-7, INV-9): one candidate's
 * ZIP holds every row of theirs in every applicant table and nothing of
 * anyone else, every document's exact bytes; refusals and the one export
 * event are recorded with ids and counts only.
 */

type Tokens = Map<string, string[]>;

const add = (tokens: Tokens, table: string, ...values: string[]) => tokens.set(table, [...(tokens.get(table) ?? []), ...values]);

async function bodyBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Seeds one row in every applicant table for `applicationId`; returns the tokens that must appear in its owner's export. */
async function seedApplication(opts: {
  tag: string;
  hm: UserActor;
  applicationId: string;
  personId: string;
  roleId: string;
  store: FileStore;
  tokens: Tokens;
  files: Map<string, Uint8Array>;
}) {
  const { tag, hm, applicationId, personId, roleId, store, tokens, files } = opts;
  const db = ownerDb();
  const now = new Date();
  add(tokens, "application", applicationId);
  add(tokens, "person", personId);

  const historyId = uuidv7();
  await db.insert(applicationHistory).values({ id: historyId, applicationId, actorUserId: hm.userId, kind: "rating_changed", toValue: "strong" });
  add(tokens, "application_history", historyId);

  const noteId = uuidv7();
  await db.insert(note).values({ id: noteId, applicationId, authorUserId: hm.userId, body: `${tag} note body` });
  add(tokens, "note", noteId, `${tag} note body`);
  await db.insert(noteMention).values({ noteId, userId: hm.userId, applicationId });
  add(tokens, "note_mention", noteId, noteId);

  await db.insert(candidateWriteup).values({
    applicationId,
    summary: `${tag} summary`,
    strengths: `${tag} strengths`,
    concerns: "",
    questions: "",
    version: 1,
    updatedBy: hm.userId,
  });
  add(tokens, "candidate_writeup", `${tag} summary`, `${tag} strengths`);

  await db.insert(applicationFormAnswer).values({ applicationId, content: [{ questionId: uuidv7(), label: "Why?", answer: `${tag} form answer` }] });
  add(tokens, "application_form_answer", `${tag} form answer`);

  const stepId = uuidv7();
  await db.insert(candidateStep).values({ id: stepId, applicationId, stepId: uuidv7(), kind: "intro_video", status: "completed", sentAt: now, sentBy: hm.userId, completedAt: now });
  add(tokens, "candidate_step", stepId);
  const submissionId = uuidv7();
  await db.insert(stepSubmission).values({
    id: submissionId,
    candidateStepId: stepId,
    applicationId,
    content: { kind: "intro_video", url: `https://video.example.org/${tag}`, note: "" },
    submittedAt: now,
  });
  add(tokens, "step_submission", submissionId, `https://video.example.org/${tag}`);

  // Two documents: one live with an odd, non-ASCII name; one removed.
  const docIds: string[] = [];
  for (const [i, name] of [`Lebenslauf ${tag} – Müller/../a:b?.pdf`, `${tag} old.txt`].entries()) {
    const id = uuidv7();
    const bytes = new TextEncoder().encode(`%PDF-1.4 ${tag} file ${i} ${id}`);
    await store.put(`documents/${id}`, bytes, { contentType: "application/pdf", size: bytes.byteLength });
    files.set(id, bytes);
    await db.insert(document).values({
      id,
      personId,
      storageKey: `documents/${id}`,
      fileName: name,
      mediaType: i === 0 ? "application/pdf" : "text/plain",
      sizeBytes: bytes.byteLength,
      sha256: "0".repeat(64),
      uploadedBy: hm.userId,
      removedAt: i === 1 ? now : null,
      removedBy: i === 1 ? hm.userId : null,
    });
    await db.insert(applicationDocument).values({ documentId: id, applicationId });
    await db.insert(documentText).values({ documentId: id, status: "searchable", method: "text", body: `${tag} extracted text ${i}` });
    add(tokens, "document", id);
    add(tokens, "application_document", id);
    add(tokens, "document_text", `${tag} extracted text ${i}`);
    docIds.push(id);
  }

  const resultId = uuidv7();
  await db.insert(assessmentResult).values({
    id: resultId,
    applicationId,
    assessment: "other",
    otherName: `${tag} test`,
    fields: { result: "x" } as never,
    documentId: docIds[0],
    source: "staff",
    recordedBy: hm.userId,
    recordedAt: now,
  });
  add(tokens, "assessment_result", resultId);

  const linkId = uuidv7();
  await db.insert(shareLink).values({ id: linkId, roleId, label: `${tag} committee`, tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
  await db.insert(shareLinkApplication).values({ shareLinkId: linkId, roleId, applicationId, addedBy: hm.userId });
  add(tokens, "share_link_application", linkId, `${tag} committee`);

  await db.insert(safeguardCheck).values({ applicationId, item: "background_check", state: "submitted", setBy: hm.userId });
  add(tokens, "safeguard_check", "background_check");

  // Epic 8 story 8.1: the hire's start date.
  const onboardingId = uuidv7();
  await db.insert(onboarding).values({ id: onboardingId, applicationId, startDate: "2027-02-08", createdBy: hm.userId });
  add(tokens, "onboarding", onboardingId);
  const onboardingTaskId = uuidv7();
  await db.insert(onboardingTask).values({ id: onboardingTaskId, onboardingId, position: 0, title: `${tag} onboarding task`, assigneeKind: "hiring_manager", dueDate: "2027-02-01" });
  add(tokens, "onboarding_task", onboardingTaskId, `${tag} onboarding task`);
  // Story 8.6: sealed details; the export opens them (INV-7).
  const sealed = await sealDetails(
    { preferredName: "", address: { line1: `${tag} Maple Court`, line2: "", city: "Testville", region: "TS", postalCode: "00000" }, emergency: { name: "Test Contact", relationship: "Friend", phone: "555 010 0000" } },
    onboardingId,
  );
  await db.insert(newHireDetails).values({ onboardingId, sealed, submittedAt: new Date(), updatedAt: new Date() });
  add(tokens, "new_hire_details", `${tag} Maple Court`);
  // Story 20.4: the hire's own answer.
  await db.insert(onboardingAnswer).values({ onboardingId, question: "before", body: `${tag} quick word`, answeredAt: new Date() });
  add(tokens, "onboarding_answer", `${tag} quick word`);

  const feedbackId = uuidv7();
  await db.insert(committeeFeedback).values({
    id: feedbackId,
    applicationId,
    receivedOn: "2026-12-02",
    source: "Personnel committee",
    body: `${tag} committee feedback`,
    recordedBy: hm.userId,
    updatedBy: hm.userId,
  });
  add(tokens, "committee_feedback", feedbackId, `${tag} committee feedback`);

  const voteId = uuidv7();
  await db.insert(applicationVote).values({ id: voteId, applicationId, body: "committee", outcome: "recommended", decidedOn: "2026-12-03", note: `${tag} vote note`, recordedBy: hm.userId });
  add(tokens, "application_vote", voteId, `${tag} vote note`);

  const messageId = uuidv7();
  await db.insert(message).values({
    id: messageId,
    applicationId,
    kind: "update",
    toEmail: `${tag.toLowerCase()}@example.org`,
    subject: `${tag} subject`,
    body: `${tag} message body`,
    status: "sent",
    sentAt: now,
    idempotencyKey: messageId,
    sentBy: hm.userId,
  });
  add(tokens, "message", messageId, `${tag} message body`);
  await db.insert(messageAttachment).values({ messageId, position: 0, documentId: docIds[0], fileName: `${tag} attached.pdf`, mediaType: "application/pdf", sizeBytes: 10 });
  add(tokens, "message_attachment", `${tag} attached.pdf`);

  const replyId = uuidv7();
  await db.insert(messageReply).values({ id: replyId, applicationId, userId: hm.userId, providerEmailId: `em_${tag}`, fromEmail: "from@example.org", subject: `${tag} re`, body: `${tag} reply body` });
  add(tokens, "message_reply", replyId, `${tag} reply body`);
  // The private address is left out of the export; the row is recognised by when it was made.
  const addressMade = new Date(Date.UTC(2026, 0, 1, 0, 0, 0, tag.charCodeAt(tag.length - 1) + tag.charCodeAt(0) * 10));
  await db.insert(replyAddress).values({ token: `secret-${tag}`, applicationId, userId: hm.userId, createdAt: addressMade });
  add(tokens, "reply_address", addressMade.toISOString());

  const contactId = uuidv7();
  await db.insert(loggedContact).values({ id: contactId, applicationId, contactedOn: "2026-12-01", way: "phone", note: `${tag} called`, loggedBy: hm.userId });
  add(tokens, "logged_contact", contactId, `${tag} called`);

  // Epic 14 (E14-REQ-19, INV-7): an interview and its interviewer are in the candidate's export.
  const interviewId = uuidv7();
  await db.insert(interview).values({
    id: interviewId,
    applicationId,
    title: `${tag} interview`,
    status: "scheduled",
    startsAt: new Date("2027-02-02T16:00:00Z"),
    lengthMinutes: 60,
    placeKind: "in_person",
    place: `${tag} room`,
    via: "ics",
    icalUid: `interview-${interviewId}@example.org`,
    scheduledBy: hm.userId,
  });
  await db.insert(interviewInterviewer).values({ interviewId, userId: hm.userId });
  add(tokens, "interview", interviewId, `${tag} interview`);
  add(tokens, "interview_interviewer", interviewId);
  // Story 14.5: a hand-picked time offered for an interview.
  const slotId = uuidv7();
  await db.insert(interviewSlot).values({ id: slotId, interviewId, startsAt: new Date("2027-02-03T16:30:00Z") });
  add(tokens, "interview_slot", slotId);
  await db.insert(interviewScorecard).values({ interviewId, userId: hm.userId, applicationId, recommendation: "yes", ratings: [], comment: `${tag} scorecard comment` });
  add(tokens, "interview_scorecard", `${tag} scorecard comment`);
  await db.insert(todayLater).values({ userId: hm.userId, kind: "new_reply", subjectId: applicationId, applicationId, hiddenAt: new Date(), until: new Date(Date.now() + 3_600_000) });
  add(tokens, "today_later");

  const personalLinkId = uuidv7();
  const tokenHash = `${tag.toLowerCase()}`.padEnd(64, "f");
  await db.insert(applicantLink).values({ id: personalLinkId, applicationId, tokenHash });
  add(tokens, "applicant_link", personalLinkId);

  return { docIds, tokenHash };
}

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const store = memoryFileStore();
  setFileStoreForTests(store);
  const role1 = await openRole(hm, "Organist");
  const role2 = await openRole(hm, "Youth Pastor");
  const role3 = await openRole(hm, "Custodian");

  const a1 = await addCandidateOk(hm, role1.id, { name: "Alma Alpha", email: "alma@example.org" });
  const a2 = await addCandidateOk(hm, role2.id, { name: "Alma Alpha", email: "alma@example.org" });
  const b1 = await addCandidateOk(hm, role1.id, { name: "Bruno Bravo", email: "bruno@example.org" });
  const b3 = await addCandidateOk(hm, role3.id, { name: "Bruno Bravo", email: "bruno@example.org" });
  const personOf = async (id: string) => (await getDb().select({ p: application.personId }).from(application).where(eq(application.id, id)))[0].p;
  const alma = await personOf(a1);
  const bruno = await personOf(b1);
  expect(await personOf(a2)).toBe(alma);
  expect(await personOf(b3)).toBe(bruno);

  const tokensA: Tokens = new Map();
  const tokensB: Tokens = new Map();
  const files = new Map<string, Uint8Array>();
  const seededA = [
    await seedApplication({ tag: "ALPHA1", hm, applicationId: a1, personId: alma, roleId: role1.id, store, tokens: tokensA, files }),
    await seedApplication({ tag: "ALPHA2", hm, applicationId: a2, personId: alma, roleId: role2.id, store, tokens: tokensA, files }),
  ];
  const seededB = [
    await seedApplication({ tag: "BRAVO1", hm, applicationId: b1, personId: bruno, roleId: role1.id, store, tokens: tokensB, files }),
    await seedApplication({ tag: "BRAVO3", hm, applicationId: b3, personId: bruno, roleId: role3.id, store, tokens: tokensB, files }),
  ];

  // Holds: A's person hold (released), a hold on A's role 2, B's person hold, a hold on B's role 3.
  const db = ownerDb();
  const holdA = uuidv7();
  const holdRole2 = uuidv7();
  const holdB = uuidv7();
  const holdRole3 = uuidv7();
  await db.insert(legalHold).values([
    { id: holdA, personId: alma, reason: "ALPHA hold reason", placedBy: hm.userId, releasedAt: new Date(), releasedBy: admin.userId },
    { id: holdRole2, roleId: role2.id, reason: "Role two dispute", placedBy: hm.userId },
    { id: holdB, personId: bruno, reason: "BRAVO hold reason", placedBy: hm.userId },
    { id: holdRole3, roleId: role3.id, reason: "Role three dispute", placedBy: hm.userId },
  ]);
  add(tokensA, "legal_hold", holdA, holdRole2, "ALPHA hold reason");
  await db.insert(keepInMind).values([
    { personId: alma, note: "ALPHA kept in mind", addedBy: hm.userId },
    { personId: bruno, note: "BRAVO kept in mind", addedBy: hm.userId },
  ]);
  add(tokensA, "keep_in_mind", "ALPHA kept in mind");
  add(tokensB, "keep_in_mind", "BRAVO kept in mind");
  add(tokensB, "legal_hold", holdB, holdRole3, "BRAVO hold reason");

  return { hm, admin, chad, store, alma, bruno, a1, a2, b1, tokensA, tokensB, files, seededA, seededB, role1, role2 };
}

const exported = async () => (await auditEvents()).filter((e) => e.action === "record.exported");

describe("candidate export", () => {
  beforeEach(resetDatabase);
  afterEach(() => setFileStoreForTests(null));

  it("E06-REQ-17 guard: every table reaching application or person is exported", async () => {
    const { rows } = await ownerDb().execute<{ t: string }>(sql`
      WITH RECURSIVE fk AS (
        SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
        FROM pg_constraint c
        WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
      ), reach(t) AS (
        SELECT 'application'::text UNION SELECT 'person'::text
        UNION SELECT fk.child FROM fk JOIN reach ON fk.parent = reach.t
      )
      SELECT t FROM reach ORDER BY t`);
    const reached = rows.map((r) => r.t.replace(/^"|"$/g, ""));
    // Sanity: the query sees the known tables.
    expect(reached).toEqual(expect.arrayContaining(["application", "person", "step_submission", "document_text", "legal_hold"]));
    const missing = reached.filter((t) => !CANDIDATE_EXPORT_TABLE_NAMES.includes(t));
    expect(missing, `tables holding candidate data that the export leaves out: ${missing.join(", ")}`).toEqual([]);
  });

  it("E06-REQ-16, 17, 19, 20: the ZIP holds every row of the candidate, nothing of another, every document's bytes, and one event with counts", async () => {
    const { hm, alma, tokensA, tokensB, files, seededA, seededB, a1, a2 } = await setup();
    const now = new Date("2026-12-15T18:30:00Z");
    const result = await exportCandidate(hm, alma, now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileName).toBe(`candidate-${alma.replace(/-/g, "").slice(-8)}-2026-12-15.zip`);

    const zip = unzipSync(await bodyBytes(result.body));
    const names = Object.keys(zip).sort();
    const docIds = seededA.flatMap((s) => s.docIds);
    expect(names).toEqual(expect.arrayContaining(["README.txt", "record.json"]));
    expect(names.filter((n) => n.startsWith("documents/"))).toHaveLength(docIds.length);

    const raw = strFromU8(zip["record.json"]);
    const record = JSON.parse(raw);

    // Every table of the export was seeded, and every row of A is in the JSON.
    for (const table of CANDIDATE_EXPORT_TABLE_NAMES) {
      expect(tokensA.get(table), `seeded ${table}`).toBeTruthy();
      for (const token of tokensA.get(table)!) expect(raw, `${table}: ${token}`).toContain(token);
    }
    // Epic 14: each application's interviews carry their interviewers' names.
    const interviewed = record.applications.flatMap((a: { interviews: { title: string; via: string; interviewers: { userName: string }[] }[] }) => a.interviews);
    expect(interviewed).toHaveLength(2);
    for (const i of interviewed) {
      expect(i.via).toBe("ics");
      expect(i.interviewers.map((x: { userName: string }) => x.userName)).toEqual(["Hana Manager"]);
    }
    // Nothing of B: no id, no text, no hold.
    for (const [table, list] of tokensB) {
      for (const token of list) if (token !== "background_check") expect(raw, `B's ${table}: ${token}`).not.toContain(token);
    }
    expect(raw).not.toContain("BRAVO");
    expect(raw).not.toContain("Role three dispute");
    // Token hashes and search vectors never leave.
    for (const s of [...seededA, ...seededB]) expect(raw).not.toContain(s.tokenHash);
    expect(raw).not.toContain("tokenHash");
    expect(raw).not.toMatch(/"search"/);

    // Shape: the person, both applications with role, stage and names of staff who acted.
    expect(record).toMatchObject({ format: "hiring-dashboard/candidate-record", exportedAt: now.toISOString(), exportedBy: { id: hm.userId, name: "Hana Manager" } });
    expect(record.person).toMatchObject({ id: alma, name: "Alma Alpha", email: "alma@example.org" });
    expect(record.applications.map((a: { id: string }) => a.id).sort()).toEqual([a1, a2].sort());
    const app1 = record.applications.find((a: { id: string }) => a.id === a1);
    expect(app1.role).toMatchObject({ title: "Organist", status: "open" });
    expect(app1.stage.name).toEqual(expect.any(String));
    expect(app1.setupVersion).toBe(1);
    expect(app1.notes[0]).toMatchObject({ body: "ALPHA1 note body", authorUserName: "Hana Manager" });
    expect(app1.notes[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(app1.history.some((h: { kind: string }) => h.kind === "added")).toBe(true);
    expect(app1.candidateSteps[0].submissions).toHaveLength(1);
    expect(app1.messages[0]).toMatchObject({ sentByName: "Hana Manager" });
    expect(app1.committeeFeedback[0]).toMatchObject({ body: "ALPHA1 committee feedback", recordedByName: "Hana Manager" });
    expect(app1.votes[0]).toMatchObject({ body: "committee", outcome: "recommended", recordedByName: "Hana Manager" });
    expect(app1.shareLinks[0]).toMatchObject({ label: "ALPHA1 committee", addedByName: "Hana Manager" });
    expect(app1.personalLinks[0]).not.toHaveProperty("tokenHash");
    expect(record.legalHolds).toHaveLength(2);
    expect(record.legalHolds.find((h: { scope: string }) => h.scope === "person")).toMatchObject({ releasedByName: "Ada Admin", reason: "ALPHA hold reason" });
    // A role hold's reason can name other people: the candidate's export says only that it exists.
    const roleHold = record.legalHolds.find((h: { scope: string }) => h.scope === "role");
    expect(roleHold).toBeDefined();
    expect(roleHold).not.toHaveProperty("reason");
    expect(JSON.stringify(record)).not.toContain("Role two dispute");

    // Documents: removed ones too, flagged; each file's exact bytes under its id and a safe name.
    expect(record.documents).toHaveLength(docIds.length);
    for (const d of record.documents) {
      expect(d.file).toBe(documentPath(d.id, d.fileName));
      expect(d.file.split("/")).toHaveLength(2);
      expect(d.fileMissing).toBe(false);
      expect(zip[d.file]).toEqual(files.get(d.id));
    }
    expect(record.documents.filter((d: { removed: boolean }) => d.removed)).toHaveLength(2);
    expect(record.documents.find((d: { removed: boolean }) => d.removed)).toMatchObject({ removedByName: "Hana Manager" });
    expect(names.some((n) => n.includes("Müller"))).toBe(true);

    const readme = strFromU8(zip["README.txt"]);
    expect(readme).toContain("Hana Manager");
    expect(readme).toContain(now.toISOString());
    expect(readme).toContain("1 year");

    // E06-REQ-20: one event, ids and counts only. The audit log is not exported.
    const events = await exported();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "person", recordId: alma });
    expect(events[0].details).toEqual({ scope: "candidate", personId: alma, applicationCount: 2, documentCount: 4 });
    expect(nonIdDetails(events[0].details, new Set(["candidate"]))).toEqual([]);
    expect(raw).not.toContain(events[0].id);
  });

  it("E06-REQ-19: a missing stored file is flagged and the ZIP still completes", async () => {
    const { admin, alma, store, seededA } = await setup();
    await store.delete(`documents/${seededA[0].docIds[0]}`);
    const result = await exportCandidate(admin, alma);
    if (!result.ok) throw new Error("export failed");
    const zip = unzipSync(await bodyBytes(result.body));
    const record = JSON.parse(strFromU8(zip["record.json"]));
    const missing = record.documents.find((d: { id: string }) => d.id === seededA[0].docIds[0]);
    expect(missing).toMatchObject({ fileMissing: true, file: null });
    expect(Object.keys(zip).filter((n) => n.startsWith("documents/"))).toHaveLength(3);
  });

  it("leaves the new hire's own details out for someone who doesn't manage onboarding, and says so (story 19.22)", async () => {
    const { hm, alma, tokensA } = await setup();
    const read = async () => {
      const result = await exportCandidate(actorFor({ id: hm.userId, name: hm.name, email: hm.email, appRole: "hiring_manager", onboardingLevel: level }), alma);
      if (!result.ok) throw new Error(result.message);
      return strFromU8(unzipSync(await bodyBytes(result.body))["record.json"]);
    };
    let level: "off" | "view" | "manage" = "manage";
    expect(await read()).toContain(`${tokensA.get("onboarding_task")![1]}`);
    for (level of ["off", "view"] as const) {
      await ownerDb().execute(sql`UPDATE "user" SET onboarding_level = ${level} WHERE id = ${hm.userId}`);
      const raw = await read();
      for (const table of ["onboarding", "onboarding_task", "onboarding_answer", "new_hire_details"]) for (const token of tokensA.get(table) ?? []) expect(raw, table).not.toContain(token);
      expect(raw).toContain("onboardingNote");
    }
  });

  it("E06-REQ-21: an interviewer is refused and the refusal recorded; nothing read", async () => {
    const { chad, alma } = await setup();
    expect(await exportCandidate(chad, alma)).toMatchObject({ ok: false, status: 403 });
    const events = await exported();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "refused", actorUserId: chad.userId, recordId: alma, details: { permission: "record.manage" } });
  });

  it("E06-REQ-16: an unknown or malformed id is not found, with no event", async () => {
    const { hm } = await setup();
    expect(await exportCandidate(hm, uuidv7())).toMatchObject({ ok: false, status: 404 });
    expect(await exportCandidate(hm, "not-an-id")).toMatchObject({ ok: false, status: 404 });
    expect(await exported()).toHaveLength(0);
  });

  it("a person with no application and no document exports an empty record", async () => {
    const { hm, alma } = await setup();
    const lone = uuidv7();
    await ownerDb().execute(sql`INSERT INTO person (id, name) VALUES (${lone}, 'Lone Person')`);
    const result = await exportCandidate(hm, lone);
    if (!result.ok) throw new Error("export failed");
    const record = JSON.parse(strFromU8(unzipSync(await bodyBytes(result.body))["record.json"]));
    expect(record).toMatchObject({ person: { id: lone }, applications: [], documents: [], legalHolds: [] });
    expect(JSON.stringify(record)).not.toContain(alma);
  });
});

describe("GET /records/export/candidates/<personId>", () => {
  beforeEach(resetDatabase);
  afterEach(() => setFileStoreForTests(null));

  const get = (personId: string, headers: Record<string, string>) =>
    GET(new Request(`${TEST_BASE_URL}/records/export/candidates/${personId}`, { headers }), { params: Promise.resolve({ personId }) });

  it("streams the ZIP with private download headers to a hiring manager", async () => {
    const { alma } = await setup();
    const cookie = await signIn("hm@example.org");
    const response = await get(alma, { cookie, "sec-fetch-site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="candidate-[0-9a-f]{8}-\d{4}-\d{2}-\d{2}\.zip"/);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(zip)).toContain("record.json");
  });

  it("answers 401 without a session, 403 cross-site (nothing recorded), 403 for an interviewer (recorded), 404 for an unknown person", async () => {
    const { alma } = await setup();
    expect((await get(alma, {})).status).toBe(401);
    const hmCookie = await signIn("hm@example.org");
    const cross = await get(alma, { cookie: hmCookie, "sec-fetch-site": "cross-site" });
    expect(cross.status).toBe(403);
    expect(cross.headers.get("cache-control")).toContain("no-store");
    expect(await exported()).toHaveLength(0);
    expect((await get(uuidv7(), { cookie: hmCookie })).status).toBe(404);
    const chadCookie = await signIn("chad@example.org");
    expect((await get(alma, { cookie: chadCookie })).status).toBe(403);
    expect(await exported()).toMatchObject([{ outcome: "refused", recordId: alma }]);
  });
});

