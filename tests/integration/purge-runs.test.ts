// The purge's file queue, links, batches and run records.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { runDailyPurge } from "@/data/access/purge";
import { getRecordsPage, placeLegalHold } from "@/data/access/records";
import { deleteEndedRoleShareLinksTx } from "@/data/hiring/purge-share-links";
import { dueForPurgeTx } from "@/data/hiring/purge";
import { applicantLink, onboarding, application, shareLink, purgeFailure, storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { addCandidateOk, auditEvents, openRole, ownerDb } from "./helpers";
import { AFTER, store, setupStaff, personOf, endRole, addDocument, suiteHooks } from "./purge-setup";

describe("the daily purge", () => {
  suiteHooks();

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
