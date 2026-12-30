// Story 26.8: the others see and tick their own steps once shown.

import { beforeEach, describe, expect, it } from "vitest";
import { getOffboarding } from "@/data/access/offboarding";
import * as change from "@/data/access/offboarding-change";
import { completeOwnStep, listOwnSteps, listTasksWithSteps } from "@/data/access/offboarding-own";
import { setStaffJob } from "@/data/access/staff-jobs";
import { auditEvents, clearEmails, readEmails, resetDatabase } from "./helpers";
import { NOW, people, start } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
});

describe("showing people their steps", () => {
  it("gives nothing before the press, and their own steps only after it", async () => {
    const p = await people();
    const runId = await start(p);
    expect((await listOwnSteps(p.office, NOW)).open).toEqual([]);
    const all = (await getOffboarding(p.admin, runId, NOW))!;
    expect(all.others.map((o) => [o.name, o.job])).toEqual([["Kelly Office", "Office"]]);
    // Whoever runs it has theirs at once.
    expect((await listOwnSteps(p.runner, NOW)).open.length).toBeGreaterThan(0);

    expect((await change.showOffboardingSteps(p.runner, runId)).ok).toBe(true);
    const mine = (await listTasksWithSteps(p.office, true, NOW)).open;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.map((t) => t.title)).toContain("Keys and fob");
    expect(mine.map((t) => t.title)).not.toContain("Church calendar");
    expect(mine[0]).toMatchObject({ hireName: "Robin Example", leaving: true, href: null });
    // Still nothing else of it.
    expect(await getOffboarding(p.office, runId, NOW)).toBeNull();
    expect((await listOwnSteps(p.manager, NOW)).open).toEqual([]);

    const keys = mine.find((t) => t.title === "Keys and fob")!;
    expect((await completeOwnStep(p.office, keys.id, NOW)).ok).toBe(true);
    expect((await listOwnSteps(p.office, NOW)).done.map((t) => t.title)).toEqual(["Keys and fob"]);
    expect(await readEmails()).toEqual([]);
  });

  it("refuses a step that isn't theirs, and records the try", async () => {
    const p = await people();
    const runId = await start(p);
    await change.showOffboardingSteps(p.admin, runId);
    const theirs = (await getOffboarding(p.admin, runId, NOW))!.tasks.find((t) => t.title === "Church calendar")!;
    expect((await completeOwnStep(p.office, theirs.id, NOW)).ok).toBe(false);
    expect((await auditEvents()).some((e) => e.action === "offboarding.updated" && e.outcome === "refused")).toBe(true);
  });

  it("never shows the person leaving a step, even one their job would give them", async () => {
    const p = await people();
    await setStaffJob(p.admin, "tech", p.ids.leaver);
    const runId = await start(p);
    await change.showOffboardingSteps(p.admin, runId);
    expect(await listTasksWithSteps(p.leaver, true, NOW)).toMatchObject({ open: [], done: [] });
    const view = (await getOffboarding(p.admin, runId, NOW))!;
    expect(view.tasks.find((t) => t.title === "Computer or iPad")!.assigneeId).toBe(p.ids.runner);
    expect(view.others.map((o) => o.id)).not.toContain(p.ids.leaver);
  });

  it("takes the steps away when they are staying", async () => {
    const p = await people();
    const runId = await start(p);
    await change.showOffboardingSteps(p.admin, runId);
    await change.endOffboarding(p.admin, runId);
    expect((await listOwnSteps(p.office, NOW)).open).toEqual([]);
  });
});
