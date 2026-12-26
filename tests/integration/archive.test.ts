// Where an archived applicant is left out, and unarchiving.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { archiveCandidate, getApplication, unarchiveCandidate } from "@/data/access/candidates";
import { listDecisionRecipients } from "@/data/access/messages";
import { getRecordsPage } from "@/data/access/records";
import { getReviewCandidate, getReviewList } from "@/data/access/review";
import { changeRoleStatus, getRole, listRoles } from "@/data/access/roles";
import { searchCandidates } from "@/data/access/search";
import { createShareLink, listShareLinks } from "@/data/access/share-links";
import { person } from "@/data/core/schema";
import { applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, nonIdDetails } from "./helpers";
import { NOW, setup, events, linkHolder, names, suiteHooks } from "./archive-setup";

describe("archive an applicant (story 6.11)", () => {
  suiteHooks();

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
});
