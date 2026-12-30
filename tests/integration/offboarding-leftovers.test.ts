// Story 26.7: what the portal still lists for someone, inside their offboarding.

import { beforeEach, describe, expect, it } from "vitest";
import { getOffboarding } from "@/data/access/offboarding";
import { setUserActive } from "@/data/access/users";
import { createShareLink } from "@/data/access/share-links";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";
import { NOW, people, start } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
});

const step = (view: NonNullable<Awaited<ReturnType<typeof getOffboarding>>>) => view.tasks.find((t) => t.mark === "leftovers")!;

describe("what the portal still lists", () => {
  it("keeps the step open until it is gone, naming it to a Portal admin only", async () => {
    const p = await people();
    const boss = actorFor(await addUser({ email: "olu@example.org", name: "Olu Other", appRole: "admin" }));
    const role = await openRole(p.leaver);
    const sam = await addCandidateOk(p.leaver, role.id, { name: "Sam Sample", email: "sam.sample@example.org" });
    const link = await createShareLink(p.leaver, role.id, { label: "Search committee", applicationIds: [sam] });
    expect(link.ok).toBe(true);
    const runId = await start(p);

    const seen = (await getOffboarding(boss, runId, NOW))!;
    expect(step(seen).state).toBe("open");
    expect(seen.listed.links.map((l) => l.label)).toEqual(["Search committee"]);

    const run = (await getOffboarding(p.runner, runId, NOW))!;
    expect(run.listed.links).toEqual([]);
    expect(run.listed.hiddenLinks).toBe(1);
    expect(JSON.stringify(run)).not.toContain("Search committee");

    await setUserActive(boss, p.ids.leaver, false);
    expect(step((await getOffboarding(boss, runId, NOW))!).state).toBe("open");
  });
});
