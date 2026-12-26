// What the daily purge deletes and what it leaves.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { runDailyPurge } from "@/data/access/purge";
import { getRecordsPage, placeLegalHold } from "@/data/access/records";
import { deleteApplicationDataTx, deletePersonIfEmptyTx } from "@/data/hiring/purge-delete";
import { application, role, shareLink, shareLinkViewer, storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, nonIdDetails, openRole } from "./helpers";
import {
  DECIDED,
  AFTER,
  BEFORE,
  store,
  setupStaff,
  personOf,
  endRole,
  addDocument,
  seedEverything,
  rowsHolding,
  purgedEvents,
  suiteHooks,
} from "./purge-setup";

describe("the daily purge", () => {
  suiteHooks();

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
});
