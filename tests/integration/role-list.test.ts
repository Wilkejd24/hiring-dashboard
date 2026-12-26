import { beforeEach, describe, expect, it } from "vitest";

/** The candidate profile's lighter read of a role (speed): the same list, permission and event as the role page's. */

const { getRole, getRoleList } = await import("@/data/access/roles");
const { archiveCandidate } = await import("@/data/access/candidates");
const { isAccessRefused } = await import("@/data/access");
const { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } = await import("./helpers");

describe("getRoleList", () => {
  beforeEach(resetDatabase);

  it("reads what getRole reads for the list, archived apart, and records the same role.viewed event", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const role = await openRole(hm);
    await addCandidateOk(hm, role.id, { name: "Kept Person", email: "kept@example.org" });
    const gone = await addCandidateOk(hm, role.id, { name: "Gone Person", email: "gone@example.org" });
    expect((await archiveCandidate(hm, gone)).ok).toBe(true);
    const now = new Date();

    const full = (await getRole(hm, role.id, now))!;
    const list = (await getRoleList(hm, role.id, now))!;

    const shared: Record<string, unknown> = { ...full };
    for (const extra of ["decisionReadout", "listingSuggestions", "team", "staff", "resumeHolders"]) delete shared[extra];
    expect(list).toEqual(shared);
    expect(list.applications.map((a) => a.name)).toEqual(["Kept Person"]);
    expect(list.archivedApplications.map((a) => a.name)).toEqual(["Gone Person"]);
    const [first, second] = (await auditEvents()).filter((e) => e.action === "role.viewed");
    expect({ ...second, id: null, occurredAt: null }).toEqual({ ...first, id: null, occurredAt: null });
  });

  it("is refused, and recorded as refused, like getRole", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const role = await openRole(hm);
    await expect(getRoleList(null, role.id)).rejects.toSatisfy(isAccessRefused);
    expect((await auditEvents()).at(-1)).toMatchObject({ action: "role.viewed", outcome: "refused", recordId: role.id });
  });
});
