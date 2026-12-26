import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { getApplicantPage, openApplicantLink, requestLinkAgain } from "@/data/access/applicant";
import { confirmImport } from "@/data/access/import-confirm"; import { previewImport } from "@/data/access/import";
import { declineApplication, moveStage, recordHire, reopenApplication, setRating } from "@/data/access/moves";
import { sendMessage } from "@/data/access/messages";
import { saveStages } from "@/data/access/roles";
import { sendStep } from "@/data/access/steps";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import type { LinkActor } from "@/data/access";
import { addCandidate, archiveCandidate, getApplication, unarchiveCandidate } from "@/data/access/candidates";
import { listDecisionRecipients } from "@/data/access/messages";
import { getRecordsPage } from "@/data/access/records";
import { getReviewCandidate, getReviewList, nameViewer, openShareLink } from "@/data/access/review";
import { changeRoleStatus, getRole, listRoles } from "@/data/access/roles";
import { searchCandidates } from "@/data/access/search";
import { createShareLink, listShareLinks } from "@/data/access/share-links";
import { person } from "@/data/core/schema";
import { applicantLink, application, applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 6.11 part 1 (E06-REQ-28..33, INV-1, INV-6, INV-9): archive and unarchive an applicant added by mistake. */

const NOW = new Date("2026-12-15T18:00:00Z");
const DAY = 86_400_000;

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const roleA = await openRole(hm, "Youth Pastor");
  const roleB = await openRole(hm, "Worship Leader");
  // Sam (the mistake) is in both roles; Kim stays visible.
  const sam = await addCandidateOk(hm, roleA.id, { name: "Sam Spam", email: "sam@example.org" });
  const samB = await addCandidateOk(hm, roleB.id, { name: "Sam Spam", email: "sam@example.org" });
  const kim = await addCandidateOk(hm, roleA.id, { name: "Kim Lee", email: "kim@example.org" });
  // Old enough to be flagged for no contact (14+ days).
  await ownerDb().update(application).set({ createdAt: new Date(NOW.getTime() - 20 * DAY) });
  const [row] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, sam));
  return { hm, admin, chad, roleA, roleB, sam, samB, kim, personId: row.personId };
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

async function linkHolder(token: string): Promise<LinkActor> {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("not open");
  const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Ruth Elder");
  if (!named.ok) throw new Error(named.message);
  return { kind: "link", shareLinkId: opened.linkId, viewerId: named.viewerId };
}

const names = (outcome: Awaited<ReturnType<typeof searchCandidates>>) => (outcome.ok && outcome.data.status === "done" ? outcome.data.results.map((r) => r.name) : outcome);

describe("archive an applicant (story 6.11)", () => {
  beforeEach(resetDatabase);

  it("E06-REQ-28, 33: archives the person, records who and when, one history entry per application, one ids-only event", async () => {
    const { hm, sam, samB, personId } = await setup();
    const result = await archiveCandidate(hm, sam);
    expect(result).toEqual({ ok: true, data: { personId, applicationCount: 2 } });

    const [row] = await getDb().select().from(person).where(eq(person.id, personId));
    expect(row.archivedBy).toBe(hm.userId);
    expect(row.archivedAt).toBeInstanceOf(Date);
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "archived"));
    expect(history.map((h) => h.applicationId).sort()).toEqual([sam, samB].sort());
    expect(history.every((h) => h.actorUserId === hm.userId)).toBe(true);

    const [event] = await events("candidate.archived");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "person", recordId: personId });
    expect(event.details).toEqual({ applicationId: sam, applicationCount: 2 });
    expect(nonIdDetails(event.details as Record<string, unknown>, new Set())).toEqual([]);
    expect(JSON.stringify(await auditEvents())).not.toContain("Sam Spam");

    // Archiving again is refused with nothing written.
    expect(await archiveCandidate(hm, samB)).toMatchObject({ ok: false, error: { code: "already_archived" } });
    expect(await events("candidate.archived")).toHaveLength(1);
  });

  it("E06-REQ-28, 29: the role candidate list leaves archived people out; the Archived filter lists them for the hiring manager only", async () => {
    const { hm, chad, roleA, roleB, sam, samB, kim } = await setup();
    await archiveCandidate(hm, sam);

    const pageA = (await getRole(hm, roleA.id, NOW))!;
    expect(pageA.applications.map((a) => a.id)).toEqual([kim]);
    expect(pageA.archivedApplications.map((a) => a.id)).toEqual([sam]);
    // The role's own counts keep them: close-out still declines their open application.
    expect(pageA.role).toMatchObject({ applicationCount: 2, openCount: 2 });
    expect(pageA.lastContact[sam]).toBeDefined();
    const pageB = (await getRole(hm, roleB.id, NOW))!;
    expect(pageB.applications).toEqual([]);
    expect(pageB.archivedApplications.map((a) => a.id)).toEqual([samB]);

    // Interviewers get no archived list.
    const chadPage = (await getRole(chad, roleA.id, NOW))!;
    expect(chadPage.applications.map((a) => a.id)).toEqual([kim]);
    expect(chadPage.archivedApplications).toEqual([]);
  });

  it("E06-REQ-28: the roles home active and no-contact counts leave archived people out", async () => {
    const { hm, roleA, roleB, sam } = await setup();
    const before = await listRoles(hm, NOW);
    expect(before.find((r) => r.id === roleA.id)).toMatchObject({ activeCount: 2, noContactCount: 2 });
    expect(before.find((r) => r.id === roleB.id)).toMatchObject({ activeCount: 1, noContactCount: 1 });

    await archiveCandidate(hm, sam);
    const after = await listRoles(hm, NOW);
    expect(after.find((r) => r.id === roleA.id)).toMatchObject({ activeCount: 1, noContactCount: 1 });
    expect(after.find((r) => r.id === roleB.id)).toMatchObject({ activeCount: 0, noContactCount: 0 });
  });

  it("E06-REQ-28: search leaves archived people out", async () => {
    const { hm, sam } = await setup();
    expect(names(await searchCandidates(hm, { q: "Sam Spam" }))).toEqual(["Sam Spam", "Sam Spam"]);
    await archiveCandidate(hm, sam);
    expect(names(await searchCandidates(hm, { q: "Sam Spam" }))).toEqual([]);
    expect(names(await searchCandidates(hm, { q: "Kim" }))).toEqual(["Kim Lee"]);
  });

  it("E06-REQ-28, 31: share-link review pages drop an archived person and show them again after unarchive", async () => {
    const { hm, roleA, sam, kim } = await setup();
    const created = await createShareLink(hm, roleA.id, { label: "Committee", applicationIds: [sam, kim] });
    if (!created.ok) throw new Error("create failed");
    const holder = await linkHolder(created.data.token);
    expect((await getReviewList(holder)).candidates.map((c) => c.applicationId).sort()).toEqual([sam, kim].sort());

    await archiveCandidate(hm, sam);
    expect((await getReviewList(holder)).candidates.map((c) => c.applicationId)).toEqual([kim]);
    expect(await getReviewCandidate(holder, sam)).toBeNull();
    const links = await listShareLinks(hm, roleA.id);
    expect(links!.links[0].candidateCount).toBe(1);
    // An archived person can't be added to a link.
    expect(await createShareLink(hm, roleA.id, { label: "Again", applicationIds: [sam] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });

    expect(await unarchiveCandidate(hm, sam)).toMatchObject({ ok: true });
    expect((await getReviewList(holder)).candidates.map((c) => c.applicationId).sort()).toEqual([sam, kim].sort());
    expect(await getReviewCandidate(holder, sam)).toMatchObject({ applicationId: sam });
  });

  it("E06-REQ-28: the decision batch and readout leave archived people out", async () => {
    const { hm, roleA, sam } = await setup();
    expect(await changeRoleStatus(hm, roleA.id, { to: "closed", attachmentCount: 0, declineReason: "Position closed." })).toMatchObject({ ok: true });
    const before = await listDecisionRecipients(hm, roleA.id, NOW);
    if (!before || before === "not_ended") throw new Error("no screen");
    expect(before.recipients).toHaveLength(2);
    await archiveCandidate(hm, sam);
    const after = await listDecisionRecipients(hm, roleA.id, NOW);
    if (!after || after === "not_ended") throw new Error("no screen");
    expect(after.recipients.map((r) => r.personName)).toEqual(["Kim Lee"]);
    expect((await getRole(hm, roleA.id, NOW))!.decisionReadout).toMatchObject({ decided: 1, waiting: 1 });
  });

  it("E06-REQ-30, 32: an archived profile still opens with its archive state; retention and the purge due list are unchanged", async () => {
    const { hm, roleA, sam } = await setup();
    await changeRoleStatus(hm, roleA.id, { to: "closed", attachmentCount: 0, declineReason: "Position closed." });
    const before = (await getApplication(hm, sam))!;
    await archiveCandidate(hm, sam);
    const profile = (await getApplication(hm, sam))!;
    expect(profile.archived).toMatchObject({ byName: "Hana Manager" });
    expect(profile.archived!.at).toBeInstanceOf(Date);
    expect(profile.records.retention).toEqual(before.records.retention);
    const [viewed] = (await events("application.viewed")).slice(-1);
    expect(viewed.details).toMatchObject({ archived: true });

    const later = new Date("2029-01-01T00:00:00Z");
    const due = (await getRecordsPage(hm, later)).due.map((d) => d.applicationId);
    expect(due).toContain(sam);
  });

  it("E06-REQ-31, 33: unarchive restores the person everywhere, clears the columns and records one event", async () => {
    const { hm, admin, roleA, sam, kim, personId } = await setup();
    await archiveCandidate(hm, sam);
    expect(await unarchiveCandidate(admin, sam)).toEqual({ ok: true, data: { personId, applicationCount: 2 } });
    const [row] = await getDb().select().from(person).where(eq(person.id, personId));
    expect(row).toMatchObject({ archivedAt: null, archivedBy: null });
    expect((await getRole(hm, roleA.id, NOW))!.applications.map((a) => a.id).sort()).toEqual([sam, kim].sort());
    expect((await getApplication(hm, sam))!.archived).toBeNull();
    const [event] = await events("candidate.unarchived");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordType: "person", recordId: personId, details: { applicationId: sam, applicationCount: 2 } });
    expect(await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "unarchived"))).toHaveLength(2);
    // Unarchiving someone not archived is refused with nothing written.
    expect(await unarchiveCandidate(hm, sam)).toMatchObject({ ok: false, error: { code: "not_archived" } });
    expect(await events("candidate.unarchived")).toHaveLength(1);
  });

  it("E06-REQ-33: interviewers are refused archive and unarchive, and each refusal is recorded", async () => {
    const { hm, chad, sam, personId } = await setup();
    expect(await archiveCandidate(chad, sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    let [row] = await getDb().select().from(person).where(eq(person.id, personId));
    expect(row.archivedAt).toBeNull();
    const [refused] = await events("candidate.archived");
    expect(refused).toMatchObject({ outcome: "refused", actorUserId: chad.userId, recordType: "application", recordId: sam });

    await archiveCandidate(hm, sam);
    expect(await unarchiveCandidate(chad, sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    [row] = await getDb().select().from(person).where(eq(person.id, personId));
    expect(row.archivedAt).not.toBeNull();
    expect((await events("candidate.unarchived")).map((e) => e.outcome)).toEqual(["refused"]);
  });

  it("E06-REQ-28: a hand add with an archived person's email is refused; the same person already in the role opens their profile", async () => {
    const { hm, roleA, sam } = await setup();
    const roleC = await openRole(hm, "Organist");
    await archiveCandidate(hm, sam);
    for (const confirmSamePerson of [false, true]) {
      const result = await addCandidate(hm, roleC.id, { name: "Sam Again", email: "SAM@example.org", confirmSamePerson });
      expect(result).toMatchObject({ ok: false, error: { code: "person_archived", fields: { email: expect.stringContaining("archived") } } });
    }
    expect(await getDb().select().from(application).where(eq(application.roleId, roleC.id))).toEqual([]);
    expect(await addCandidate(hm, roleA.id, { name: "Sam Again", email: "sam@example.org" })).toEqual({ ok: true, data: { status: "duplicate", applicationId: sam, roleId: roleA.id } });
  });

  it("unknown or malformed application ids are not found, with no allowed event", async () => {
    const { hm } = await setup();
    expect(await archiveCandidate(hm, "nope")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await archiveCandidate(hm, "0193f1e2-0000-7000-8000-000000000000")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await events("candidate.archived")).filter((e) => e.outcome === "allowed")).toEqual([]);
  });

  it("full review 1: archive ends the applicant's links; an archived person gets no link again; unarchive doesn't revive old links, a new one works", async () => {
    const { hm, sam, samB } = await setup();
    const issued = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    const issuedB = await getDb().transaction((tx) => issueLinkTx(tx, samB));
    expect(await openApplicantLink(issued!.token, { ip: null })).toBe(true);

    await archiveCandidate(hm, sam);
    const links = await getDb().select().from(applicantLink);
    expect(links.every((l) => l.replacedAt !== null)).toBe(true);
    expect(await openApplicantLink(issuedB!.token, { ip: null })).toBe(false);
    expect(await getApplicantPage(issued!.token, { ip: null })).toMatchObject({ state: "refused" });

    // A link issued while archived (e.g. by the public form) is refused as archived.
    const fresh = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    expect(await getApplicantPage(fresh!.token, { ip: null })).toEqual({ state: "refused", rule: "archived" });
    const refused = (await events("applicant_link.refused")).at(-1)!;
    expect(refused.details).toMatchObject({ rule: "archived" });

    // "Email me my link again" sends nothing for an archived person.
    const before = (await getDb().select().from(applicantLink)).length;
    expect(await requestLinkAgain({ email: "sam@example.org", honeypot: "", ip: null })).toMatchObject({ status: 200 });
    expect(await getDb().select().from(applicantLink)).toHaveLength(before);

    await unarchiveCandidate(hm, sam);
    expect(await getApplicantPage(issued!.token, { ip: null })).toMatchObject({ state: "refused", rule: "replaced" });
    const resent = await getDb().transaction((tx) => issueLinkTx(tx, sam));
    expect(await getApplicantPage(resent!.token, { ip: null })).toMatchObject({ state: "ok" });
  });

  it("full review 2: an import row matching an archived person is marked in the preview and not imported", async () => {
    const { hm, sam } = await setup();
    const roleC = await openRole(hm, "Organist");
    await archiveCandidate(hm, sam);
    const csv = { text: "name,email address\nSam Spam,SAM@example.org\nNew Person,new@example.org\n", name: "export.csv" };
    const preview = await previewImport(hm, roleC.id, { csv, choices: "{}", entries: "[]" });
    if (!preview.ok) throw new Error(JSON.stringify(preview));
    expect(preview.data.rows.map((r) => [r.status, r.cause])).toEqual([
      ["skipped", "matches an archived candidate. Unarchive them first"],
      ["create", null],
    ]);
    const done = await confirmImport(hm, roleC.id, { csv, choices: "{}", assignments: "{}", zip: null });
    expect(done).toMatchObject({ ok: true, data: { imported: 1, skippedRows: 1 } });
    const inRole = await getDb().select({ personId: application.personId }).from(application).where(eq(application.roleId, roleC.id));
    expect(inRole).toHaveLength(1);
  });

  it("full review 7: messages, steps and moves are refused for an archived candidate and the refusals are recorded; rating still works", async () => {
    const { hm, sam } = await setup();
    await archiveCandidate(hm, sam);
    const ARCHIVED = { ok: false, error: { code: "forbidden", message: "This candidate is archived. Unarchive them to make changes." } };
    const message = { messageId: uuidv7(), templateId: STARTER_TEMPLATES[0].id, kind: "update", subject: "Hello", body: "Hi" };
    expect(await sendMessage(hm, sam, message)).toMatchObject(ARCHIVED);
    expect(await sendStep(hm, sam, uuidv7())).toMatchObject(ARCHIVED);
    expect(await moveStage(hm, sam, { stageId: uuidv7(), reason: "x" })).toMatchObject(ARCHIVED);
    expect(await declineApplication(hm, sam, { reason: "x" })).toMatchObject(ARCHIVED);
    expect(await recordHire(hm, sam, { reason: "x", startDate: HIRE_START })).toMatchObject(ARCHIVED);
    expect(await reopenApplication(hm, sam, { reason: "x" })).toMatchObject(ARCHIVED);
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused" && (e.details as { rule?: string }).rule === "archived");
    expect(refusals.map((e) => e.action).sort()).toEqual(
      ["application.declined", "application.hired", "application.reopened", "application.stage_changed", "candidate_step.sent", "message.created"].sort(),
    );
    const [app] = await getDb().select().from(application).where(eq(application.id, sam));
    expect(app.outcome).toBeNull();
    expect(await setRating(hm, sam, { rating: "maybe" })).toMatchObject({ ok: true });
    await unarchiveCandidate(hm, sam);
    expect(await declineApplication(hm, sam, { reason: "Not a fit" })).toMatchObject({ ok: true });
  });

  it("full review 5: removing a stage held only by archived candidates names them", async () => {
    const { hm, roleB, samB } = await setup();
    await archiveCandidate(hm, samB);
    const page = (await getRole(hm, roleB.id, NOW))!;
    const stages = page.role.currentVersion.definition.stages;
    const result = await saveStages(hm, roleB.id, { ...page.role.currentVersion.definition, stages: stages.slice(1) });
    expect(result).toMatchObject({ ok: false, error: { code: "stage_in_use", message: expect.stringContaining("1 candidate is in it, 1 of them archived. Move them, or unarchive and move the archived one, first.") } });
  });
});
