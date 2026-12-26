import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createRole, deleteDraftRole } from "@/data/access/roles";
import { auditEvent } from "@/data/core/schema";
import {
  application,
  jobBoardPost,
  legalHold,
  role,
  roleSetupVersion,
  roleTeamMember,
  shareLink,
  shareLinkViewer,
} from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";
import { v7 as uuidv7 } from "uuid";
import { person } from "@/data/core/schema";

/** Deleting a Draft role, through the data access layer. The app pool signs in as `hiring_app`, so its DELETE grants are exercised. */

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const made = await createRole(hm, { title: "Organist", worksWithMinors: false });
  if (!made.ok) throw new Error("no role");
  return { hm, chad, roleId: made.data.id, versionId: made.data.currentVersion.id };
}

/** One row in every table that points at a role and may exist without candidates. */
async function fill(roleId: string, userId: string) {
  const db = getDb();
  await db.insert(roleTeamMember).values({ roleId, userId });
  await db.insert(jobBoardPost).values({ id: uuidv7(), roleId, boardKey: "indeed", postedOn: "2026-12-01", createdBy: userId });
  const linkId = uuidv7();
  await db.insert(shareLink).values({ id: linkId, roleId, label: "Committee", tokenHash: Buffer.alloc(32, 7), createdBy: userId });
  await db.insert(shareLinkViewer).values({ id: uuidv7(), shareLinkId: linkId, name: "Pat Example" });
  await db
    .insert(legalHold)
    .values({ id: uuidv7(), roleId, reason: "Old dispute", placedBy: userId, releasedBy: userId, releasedAt: new Date() });
}

async function counts() {
  const db = getDb();
  return Promise.all(
    [role, roleSetupVersion, roleTeamMember, jobBoardPost, shareLink, shareLinkViewer, legalHold].map(async (t) => (await db.select().from(t)).length),
  );
}

async function addApplication(roleId: string, versionId: string) {
  const personId = uuidv7();
  await getDb().insert(person).values({ id: personId, name: "Sam Rivera", email: "sam@example.org" });
  await getDb().insert(application).values({ id: uuidv7(), roleId, personId, setupVersionId: versionId, stageId: uuidv7(), origin: "imported" });
}

const deletions = async () => (await auditEvents()).filter((e) => e.action === "role.deleted");

describe("deleting a draft role", () => {
  beforeEach(resetDatabase);

  it("deletes a draft with a team, setup, job board marks and links, leaving nothing but the audit events", async () => {
    const { hm, roleId } = await setup();
    await fill(roleId, hm.userId);
    expect(await counts()).toEqual([1, 1, 1, 1, 1, 1, 1]);

    expect(await deleteDraftRole(hm, roleId)).toEqual({ ok: true, data: null });

    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const [event] = await deletions();
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "role", recordId: roleId });
    expect(event.details).toEqual({ status: "draft" });
    expect(await getDb().select().from(auditEvent).where(eq(auditEvent.action, "role.created"))).toHaveLength(1);
    expect(await deleteDraftRole(hm, roleId)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it.each(["open", "on_hold", "filled", "closed"] as const)("refuses a role that is %s", async (status) => {
    const { hm, roleId } = await setup();
    await ownerDb()
      .update(role)
      .set({ status, ...(status === "filled" || status === "closed" ? { attachmentCount: 0, closedAt: new Date() } : {}) })
      .where(eq(role.id, roleId));
    expect(await deleteDraftRole(hm, roleId)).toMatchObject({ ok: false, error: { code: "role_not_draft" } });
    expect((await counts()).slice(0, 2)).toEqual([1, 1]);
    expect(await deletions()).toEqual([]);
  });

  it("refuses a draft with an application and keeps everything", async () => {
    const { hm, roleId, versionId } = await setup();
    await fill(roleId, hm.userId);
    await addApplication(roleId, versionId);
    expect(await deleteDraftRole(hm, roleId)).toMatchObject({ ok: false, error: { code: "role_has_candidates", message: expect.stringContaining("has candidates") } });
    expect(await counts()).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(await getDb().select().from(application)).toHaveLength(1);
    expect(await deletions()).toEqual([]);
  });

  it("refuses a draft under a legal hold", async () => {
    const { hm, roleId } = await setup();
    await getDb().insert(legalHold).values({ id: uuidv7(), roleId, reason: "Dispute", placedBy: hm.userId });
    expect(await deleteDraftRole(hm, roleId)).toMatchObject({ ok: false, error: { message: "This role is under a legal hold, so it can't be deleted." } });
    expect((await counts())[0]).toBe(1);
  });

  it("refuses an interviewer, and a hiring manager outside a limited role; the team lead may", async () => {
    const { hm, chad, roleId } = await setup();
    expect(await deleteDraftRole(chad, roleId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await deleteDraftRole(null, roleId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Outside", appRole: "hiring_manager" }));
    await getDb().update(role).set({ limitedToTeam: true, hiringLeadId: hm.userId }).where(eq(role.id, roleId));
    expect(await deleteDraftRole(other, roleId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await counts())[0]).toBe(1);
    expect((await deletions()).map((e) => e.outcome)).toEqual(["refused", "refused", "refused"]);
    expect(await deleteDraftRole(hm, roleId)).toMatchObject({ ok: true });
  });
});
