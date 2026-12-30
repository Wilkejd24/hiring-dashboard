// The menu and Home read only offboardings with a step open: the filter and the drawn view must always agree.

import { beforeEach, describe, expect, it } from "vitest";
import { getOffboarding, listOffboardings } from "@/data/access/offboarding";
import * as change from "@/data/access/offboarding-change";
import { countLateLeaving } from "@/data/access/offboarding-counts";
import { setUserActive } from "@/data/access/users";
import { resetDatabase } from "./helpers";
import { NOW, people, start, type People } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
});

async function finishByHand(p: People, runId: string) {
  for (const t of (await getOffboarding(p.admin, runId, NOW))!.tasks) {
    if (t.state === "open" && t.mark !== "portal_access" && t.mark !== "receipts" && t.mark !== "leftovers") {
      expect((await change.setOffboardingSkip(p.admin, runId, t.id, true)).ok).toBe(true);
    }
  }
}

/** Under way on the first page, and not under Finished. */
async function agrees(p: People, runId: string, finished: boolean) {
  expect((await getOffboarding(p.admin, runId, NOW))!.finished).toBe(finished);
  const list = await listOffboardings(p.admin, NOW);
  expect(list.runs.map((r) => r.run.id)).toEqual(finished ? [] : [runId]);
  expect(list.finished.map((r) => r.id)).toEqual(finished ? [runId] : []);
}

describe("a finished offboarding", () => {
  it("is under way again when turning access back on unticks its step", async () => {
    const p = await people();
    const runId = await start(p);
    await finishByHand(p, runId);
    await agrees(p, runId, false);
    expect((await setUserActive(p.admin, p.ids.leaver, false)).ok).toBe(true);
    await agrees(p, runId, true);
    expect((await listOffboardings(p.admin, NOW)).finished[0]).toMatchObject({ name: "Robin Example", stayed: false });

    expect((await setUserActive(p.admin, p.ids.leaver, true)).ok).toBe(true);
    await agrees(p, runId, false);
    const later = new Date("2027-02-01T16:00:00Z");
    expect(await countLateLeaving(p.admin, [], later)).toBeGreaterThan(0);
  });

  it("is listed with only that they stayed, and counts nothing", async () => {
    const p = await people();
    const runId = await start(p);
    expect((await change.endOffboarding(p.admin, runId)).ok).toBe(true);
    await agrees(p, runId, true);
    expect((await listOffboardings(p.admin, NOW)).finished[0]!.stayed).toBe(true);
    expect(await countLateLeaving(p.admin, [], new Date("2027-02-01T16:00:00Z"))).toBe(0);
  });
});
