// Dates and holds that keep an application from the purge.

import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { runDailyPurge } from "@/data/access/purge";
import { placeLegalHold } from "@/data/access/records";
import { document, documentText, person } from "@/data/core/schema";
import { dueForPurgeTx } from "@/data/hiring/purge";
import { applicantLink, application, legalHold } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, openRole, ownerDb } from "./helpers";
import { AFTER, BEFORE, store, setupStaff, personOf, endRole, addDocument, seedEverything, rowsHolding, purgedEvents, suiteHooks } from "./purge-setup";

describe("the daily purge", () => {
  suiteHooks();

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
});
