// Stories 26.4 and 26.8: who may see that someone is leaving, door by door.

import { beforeEach, describe, expect, it } from "vitest";
import { listAccessLog } from "@/data/access/access-log";
import { countLateLeaving } from "@/data/access/offboarding-counts";
import { seesLeaving } from "@/data/access/offboarding-nav";
import { countLateTasksForHome, countLateTasksForMenu } from "@/data/access/onboarding-staff";
import { getOffboarding, getPersonOffboarding, listOffboardings, startOffboarding } from "@/data/access/offboarding";
import * as change from "@/data/access/offboarding-change";
import { completeOwnStep, listOwnSteps } from "@/data/access/offboarding-own";
import { possessionKinds } from "@/data/offboarding/possession-kinds";
import { addUser, actorFor, auditEvents, resetDatabase } from "./helpers";
import { LAST_DAY, NOW, people, start, type People } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
});

/** A week after the last day, so plenty is late. */
const LATER = new Date("2027-01-22T16:00:00Z");

const everyChange = (actor: People["admin"], runId: string, taskId: string, runnerId: string) => [
  change.setOffboardingTick(actor, runId, taskId, true),
  change.setOffboardingSkip(actor, runId, taskId, true),
  change.offboardingHadNone(actor, runId, taskId),
  change.addOffboardingTask(actor, runId, "know", { title: "Say goodbye", who: "office" }),
  change.editOffboardingTask(actor, runId, taskId, { title: "Say goodbye", who: "office" }),
  change.setOffboardingLastDay(actor, runId, "2027-02-01", NOW),
  change.setOffboardingRunner(actor, runId, runnerId),
  change.setOffboardingEmailTo(actor, runId, runnerId),
  change.showOffboardingSteps(actor, runId),
  change.endOffboarding(actor, runId),
];

async function started() {
  const p = await people();
  const runId = await start(p);
  const task = (await getOffboarding(p.admin, runId, NOW))!.tasks.find((t) => t.title === "Tell payroll")!;
  return { p, runId, taskId: task.id };
}

describe("who may see that someone is leaving", () => {
  it("is Portal admins and whoever runs it", async () => {
    const { p, runId } = await started();
    for (const who of [p.admin, p.runner]) {
      expect((await getOffboarding(who, runId, NOW))?.person.name).toBe("Robin Example");
      expect((await listOffboardings(who, NOW)).runs).toHaveLength(1);
    }
    expect((await getPersonOffboarding(p.admin, p.ids.leaver, NOW))?.id).toBe(runId);
  });

  it("is not someone with Manage in Onboarding, a job holder before being shown, or the person leaving, an admin or not", async () => {
    const { p, runId, taskId } = await started();
    for (const who of [p.manager, p.office, p.leaver]) {
      expect(await getOffboarding(who, runId, NOW)).toBeNull();
      expect((await listOffboardings(who, NOW)).runs).toEqual([]);
      expect(await listOwnSteps(who, NOW)).toEqual({ open: [], done: [] });
      expect(await countLateTasksForMenu(who, LATER).catch(() => 0)).toBe(0);
      expect(await countLateTasksForHome(who, { taskIds: [], applicationIds: [] }, LATER).catch(() => 0)).toBe(0);
      // Every change answers as for an offboarding that does not exist.
      const gone = await change.endOffboarding(who, "0193c000-0000-7000-8000-00000000dead");
      for (const result of await Promise.all(everyChange(who, runId, taskId, p.ids.office))) expect(result).toEqual(gone);
      expect((await completeOwnStep(who, taskId, NOW)).ok).toBe(false);
    }
    // Only a Portal admin's page asks this, and it never answers about the one asking.
    expect(await getPersonOffboarding(p.leaver, p.ids.leaver, NOW)).toBeNull();
  });

  it("counts late steps in the menu and on Home for those who may see them only", async () => {
    const { p } = await started();
    const admin = await countLateTasksForMenu(p.admin, LATER);
    expect(admin).toBeGreaterThan(0);
    expect(await countLateTasksForHome(p.admin, { taskIds: [], applicationIds: [] }, LATER)).toBe(admin);
    expect(await countLateTasksForMenu(p.leaver, LATER)).toBe(0);
    expect(await countLateTasksForMenu(p.manager, LATER)).toBe(0);
  });

  it("changes the menu only for those who may see one, and counts for whoever runs one without the module", async () => {
    const { p } = await started();
    expect(await seesLeaving(p.admin)).toBe(true);
    expect(await seesLeaving(p.runner)).toBe(true);
    expect(await seesLeaving(p.office)).toBe(false);
    expect(await seesLeaving(p.manager)).toBe(false);
    // Morgan has no Onboarding module, and counts only the leaving steps.
    const late = await countLateLeaving(p.runner, [], LATER);
    expect(late).toBeGreaterThan(0);
    expect(await countLateLeaving(p.office, [], LATER)).toBe(0);
    expect(await countLateLeaving(p.leaver, [], LATER)).toBe(0);
  });

  it("keeps the log's lines about it from the person leaving, and names nobody in them", async () => {
    const { p, runId, taskId } = await started();
    await change.setOffboardingTick(p.runner, runId, taskId, true);
    await listOffboardings(p.admin, NOW);
    await change.endOffboarding(p.manager, runId);
    await startOffboarding(p.manager, {}, NOW);

    const about = (await auditEvents()).filter((e) => e.action.startsWith("offboarding."));
    expect(about.map((e) => e.action)).toEqual(expect.arrayContaining(["offboarding.started", "offboarding.updated", "offboarding.listed", "offboarding.viewed"]));
    expect(about.every((e) => e.recordType === "offboarding" && !JSON.stringify(e.details).includes(p.ids.leaver))).toBe(true);
    expect((await listAccessLog(p.admin, {})).some((e) => e.action.startsWith("offboarding."))).toBe(true);
    expect((await listAccessLog(p.leaver, {})).filter((e) => e.action.startsWith("offboarding."))).toEqual([]);
  });

  it("does not let an admin start their own, nor let the one leaving run it", async () => {
    const p = await people();
    const own = await startOffboarding(p.admin, { personId: p.ids.admin, lastDay: LAST_DAY, runnerId: p.ids.runner, has: possessionKinds }, NOW);
    expect(own).toMatchObject({ ok: false, error: { fields: { personId: "Choose who is leaving." } } });
    const runsOwn = await startOffboarding(p.admin, { personId: p.ids.leaver, lastDay: LAST_DAY, runnerId: p.ids.leaver, has: possessionKinds }, NOW);
    expect(runsOwn).toMatchObject({ ok: false, error: { fields: { runnerId: expect.any(String) } } });
    for (const who of [p.runner, p.manager]) {
      expect(await startOffboarding(who, { personId: p.ids.leaver, lastDay: LAST_DAY, runnerId: p.ids.runner, has: [] }, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
  });

  it("leaves Portal admins with it when whoever runs it is no longer active", async () => {
    const { p, runId } = await started();
    const other = actorFor(await addUser({ email: "olu@example.org", name: "Olu Other", appRole: "admin" }));
    const { setUserActive } = await import("@/data/access/users");
    expect((await setUserActive(p.admin, p.ids.runner, false)).ok).toBe(true);
    expect(await getOffboarding(p.runner, runId, NOW)).toBeNull();
    expect((await getOffboarding(other, runId, NOW))?.run.id).toBe(runId);
  });
});
