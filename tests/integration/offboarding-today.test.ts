// Story 26.6: an offboarding started on the last day.

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getOffboarding } from "@/data/access/offboarding";
import * as change from "@/data/access/offboarding-change";
import { setUserActive } from "@/data/access/users";
import { groupsOf } from "@/data/offboarding/days";
import { ownerDb, resetDatabase } from "./helpers";
import { NOW, TODAY, people, start, type People } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
});

const view = async (p: People, runId: string) => (await getOffboarding(p.admin, runId, NOW))!;

describe("when the last day is today", () => {
  it("puts access and email first, then today's things, then the week, with the days to match", async () => {
    const p = await people();
    const runId = await start(p, { lastDay: TODAY });
    const { tasks, run } = await view(p, runId);
    expect(groupsOf(run).map((g) => g.title)).toEqual(["Right now", "Then today", "This week", "Three months later"]);
    const of = (key: string) => tasks.filter((t) => t.group === key).map((t) => t.title);
    expect(of("right_now").sort()).toEqual(["Email", "Staff portal"]);
    expect(of("then_today")).toEqual(expect.arrayContaining(["Keys and fob", "Planning Center", "Copy machine scans"]));
    expect(of("then_today")).not.toContain("Last receipts and mileage");
    expect(of("this_week")).toEqual(expect.arrayContaining(["Tell payroll", "Last receipts and mileage", "Name off the door"]));
    const due = Object.fromEntries(tasks.map((t) => [t.title, t.due]));
    expect(due["Email"]).toBe(TODAY);
    expect(due["Keys and fob"]).toBe(TODAY);
    expect(due["Tell payroll"]).toBe("2027-01-05");
    expect(due["Move their files to the shared drive"]).toBe("2027-01-11");
    expect(due["Name off the door"]).toBe("2027-01-11");
  });

  it("goes back to the usual order when the last day is moved later", async () => {
    const p = await people();
    const runId = await start(p, { lastDay: TODAY });
    await change.setOffboardingLastDay(p.admin, runId, "2027-02-01", NOW);
    expect(groupsOf((await view(p, runId)).run)).toHaveLength(5);
  });

  it("turns access off even when the offboarding's own save fails", async () => {
    const p = await people();
    const runId = await start(p, { lastDay: TODAY });
    const email = (await view(p, runId)).tasks.find((t) => t.title === "Email")!;
    await ownerDb().execute(sql`ALTER TABLE offboarding_task RENAME TO offboarding_task_away`);
    try {
      await expect(change.setOffboardingTick(p.admin, runId, email.id, true)).rejects.toThrow();
      expect((await setUserActive(p.admin, p.ids.leaver, false)).ok).toBe(true);
    } finally {
      await ownerDb().execute(sql`ALTER TABLE offboarding_task_away RENAME TO offboarding_task`);
    }
    expect((await view(p, runId)).tasks.find((t) => t.mark === "portal_access")!.state).toBe("done");
  });
});
