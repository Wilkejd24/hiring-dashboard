import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getRoleList, getRoleListBeside } from "@/data/access/roles";
import { role as roleTable } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Perf: the candidate profile reads Previous/Next's list beside the profile; it must record exactly what reading it after did. */
const NOW = new Date("2026-12-22T18:00:00Z");

async function setUp() {
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const r = await openRole(admin);
  return { admin, hm, r };
}
const events = async () => (await auditEvents()).filter((e) => e.action === "role.viewed").map(({ actorUserId, outcome, recordId, details }) => ({ actorUserId, outcome, recordId, details }));

describe("getRoleListBeside", () => {
  beforeEach(resetDatabase);

  it("wanted: the same list and the same event as getRoleList", async () => {
    const { hm, r } = await setUp();
    const plain = await getRoleList(hm, r.id, NOW);
    const [first] = await events();
    expect(await getRoleListBeside(hm, r.id, Promise.resolve(true), NOW)).toEqual(plain);
    expect(await events()).toEqual([first, first]);
  });

  it("not wanted: nothing is returned and nothing recorded", async () => {
    const { hm, r } = await setUp();
    expect(await getRoleListBeside(hm, r.id, Promise.resolve(false), NOW)).toBeNull();
    expect(await events()).toEqual([]);
  });

  it("a viewer outside a limited role is refused, and recorded, only when it is wanted", async () => {
    const { hm, r } = await setUp();
    await getDb().update(roleTable).set({ limitedToTeam: true, hiringLeadId: null }).where(eq(roleTable.id, r.id));
    expect(await getRoleListBeside(hm, r.id, Promise.resolve(false), NOW)).toBeNull();
    expect(await events()).toEqual([]);
    await expect(getRoleListBeside(hm, r.id, Promise.resolve(true), NOW)).rejects.toThrow();
    expect(await events()).toEqual([expect.objectContaining({ actorUserId: hm.userId, outcome: "refused", recordId: r.id })]);
  });
});
