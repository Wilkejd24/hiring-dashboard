// Story 26.2: the offboarding list and the three jobs both lists use.

import { readFile } from "node:fs/promises";
import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { isAccessRefused } from "@/data/access";
import { addOffboardingStep, listOffboardingSteps, moveOffboardingStep, removeOffboardingStep, updateOffboardingStep } from "@/data/access/offboarding-steps";
import { listStaffJobs, setStaffJob } from "@/data/access/staff-jobs";
import { recordHire } from "@/data/access/moves";
import { startOnboarding } from "@/data/access/onboarding";
import { onboardingTask, onboardingTemplateTask } from "@/data/hiring/schema";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { jobHoldersTx } from "@/data/offboarding/jobs";
import { offboardingStep } from "@/data/offboarding/schema";
import { STARTER_STEPS } from "@/data/offboarding/starter-steps";
import { user } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

beforeEach(async () => {
  await resetDatabase();
});

async function people() {
  const admin = await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
  const staff = await addUser({ email: "sam@example.org", name: "Sam Sample", appRole: "staff" });
  return { admin: actorFor(admin), staff: actorFor(staff), staffRow: staff };
}

const step = { title: "Hand back the van key", details: "", who: "office", whoUserId: null, takesBack: "keys" };
const inPart = async (actor: Parameters<typeof listOffboardingSteps>[0], part: string) => (await listOffboardingSteps(actor)).filter((s) => s.part === part);

describe("the offboarding list", () => {
  it("the migration's seed is the list the tests reset to", async () => {
    const migration = await readFile("db/migrations/0094_offboarding_steps.sql", "utf8");
    const insert = migration.slice(migration.indexOf('INSERT INTO "offboarding_step"'));
    await ownerDb().execute(sql`delete from offboarding_step`);
    await ownerDb().execute(sql.raw(insert));
    const rows = await ownerDb().select().from(offboardingStep).orderBy(asc(offboardingStep.id));
    expect(rows.map(({ id, part, position, title, details, who, takesBack, mark }) => ({ id, part, position, title, details, who, takesBack, mark }))).toEqual(STARTER_STEPS);
  });

  it("has the paper list's 22 steps in five parts", async () => {
    const { admin } = await people();
    const list = await listOffboardingSteps(admin);
    const counts = ["know", "collect", "turn_off", "week_after", "later"].map((part) => list.filter((s) => s.part === part).length);
    expect(counts).toEqual([4, 4, 9, 4, 1]);
    expect(list.map((s) => s.title)).not.toContain("Set the last day");
  });

  it("adds, edits, moves within its part and removes a step, logging ids only", async () => {
    const { admin } = await people();
    expect((await addOffboardingStep(admin, "collect", step)).ok).toBe(true);
    const added = (await inPart(admin, "collect")).at(-1)!;
    expect(added).toMatchObject({ title: step.title, who: "office", takesBack: "keys", position: 5 });
    expect((await updateOffboardingStep(admin, added.id, { ...step, title: "Van key" })).ok).toBe(true);
    expect((await moveOffboardingStep(admin, added.id, "up")).ok).toBe(true);
    expect((await inPart(admin, "collect")).map((s) => s.title)[3]).toBe("Van key");
    expect((await removeOffboardingStep(admin, added.id)).ok).toBe(true);
    expect(await inPart(admin, "collect")).toHaveLength(4);
    const events = (await auditEvents()).filter((e) => e.action === "offboarding.list.updated");
    expect(events.map((e) => (e.details as { change: string }).change)).toEqual(["added", "updated", "moved", "removed"]);
    expect(JSON.stringify(events)).not.toContain("Van key");
  });

  it("refuses a change to the portal's three steps sent by hand", async () => {
    const { admin } = await people();
    const portal = (await listOffboardingSteps(admin)).filter((s) => ["portal_access", "receipts", "leftovers"].includes(s.mark ?? ""));
    expect(portal.map((s) => s.title)).toEqual(["Last receipts and mileage", "Staff portal", "Finish what the portal still lists for them"]);
    for (const s of portal) {
      for (const result of [await updateOffboardingStep(admin, s.id, step), await removeOffboardingStep(admin, s.id), await moveOffboardingStep(admin, s.id, "up")]) {
        expect(result).toMatchObject({ ok: false, error: { message: "This step is part of the portal and is always here." } });
      }
    }
    expect(await listOffboardingSteps(admin)).toHaveLength(22);
  });

  it("is refused without onboarding.manage, and so are the jobs", async () => {
    const { staff, staffRow } = await people();
    for (const read of [listOffboardingSteps(staff), listStaffJobs(staff)]) expect(isAccessRefused(await read.catch((e: unknown) => e))).toBe(true);
    for (const write of [await addOffboardingStep(staff, "know", step), await setStaffJob(staff, "office", staffRow.id)]) expect(write).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("who does what", () => {
  const holders = () => getDb().transaction((tx) => jobHoldersTx(tx));

  it("starts with nobody, takes one active person a job, and drops them while their access is off", async () => {
    const { admin, staffRow } = await people();
    expect((await listStaffJobs(admin)).map((j) => [j.job, j.userId])).toEqual([["office", null], ["tech", null], ["payroll", null]]);
    expect((await setStaffJob(admin, "office", staffRow.id)).ok).toBe(true);
    expect([...(await holders())]).toEqual([["office", staffRow.id]]);
    await getDb().update(user).set({ active: false }).where(eq(user.id, staffRow.id));
    expect((await holders()).size).toBe(0);
    expect(await setStaffJob(admin, "tech", staffRow.id)).toMatchObject({ ok: false, error: { fields: { userId: "Choose an active staff member." } } });
    expect((await setStaffJob(admin, "office", null)).ok).toBe(true);
  });

  it("an onboarding step given to a job is stored as the person it was then, or whoever runs it", async () => {
    const { admin, staffRow } = await people();
    await setStaffJob(admin, "office", staffRow.id);
    const tasks = await ownerDb().select().from(onboardingTemplateTask).where(eq(onboardingTemplateTask.templateId, STARTER_TEMPLATE_ID)).orderBy(asc(onboardingTemplateTask.position));
    await ownerDb().update(onboardingTemplateTask).set({ assigneeKind: "office" }).where(eq(onboardingTemplateTask.id, tasks[0]!.id));
    await ownerDb().update(onboardingTemplateTask).set({ assigneeKind: "tech" }).where(eq(onboardingTemplateTask.id, tasks[1]!.id));
    const applicationId = await addCandidateOk(admin, (await openRole(admin, "Office Manager")).id, { name: "Robin Example", email: "robin@example.org" });
    expect(await recordHire(admin, applicationId, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
    expect(await startOnboarding(admin, applicationId, { templateId: STARTER_TEMPLATE_ID })).toMatchObject({ ok: true });
    const copies = await getDb().select().from(onboardingTask);
    const at = (from: string) => copies.find((c) => c.copiedFrom === from)!;
    expect(at(tasks[0]!.id)).toMatchObject({ assigneeKind: "user", assigneeUserId: staffRow.id });
    expect(at(tasks[1]!.id)).toMatchObject({ assigneeKind: "hiring_manager", assigneeUserId: null });
  });
});
