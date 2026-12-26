// Who may change roles, and what is recorded.

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeRoleStatus, createRole, getRole, listRoles, saveStages, updateRole } from "@/data/access/roles";
import { ROLE_PERMISSIONS, permissions } from "@/data/identity/permissions";
import { applicationOrigins, historyKinds, roleStatuses } from "@/data/hiring/model";
import { role, roleSetupVersion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { v7 as uuidv7 } from "uuid";
import { auditEvents, nonIdDetails, openRole } from "./helpers";
import { people, versions, current, withStages, suiteHooks } from "./roles-setup";

describe("roles", () => {
  suiteHooks();

  it("E02-REQ-43, INV-1, INV-9: an interviewer's changes are refused and recorded; reads work", async () => {
    const { hm, interviewer } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const before = (await auditEvents()).length;

    const attempts = [
      ["role.created", await createRole(interviewer, { title: "Sneaky", worksWithMinors: false })],
      ["role.updated", await updateRole(interviewer, r.id, { title: "Sneaky", worksWithMinors: false })],
      ["role.stages_changed", await saveStages(interviewer, r.id, withStages(def, def.stages.slice(0, 2)))],
      ["role.status_changed", await changeRoleStatus(interviewer, r.id, { to: "on_hold" })],
      // Invalid input is still refused for permission first, and recorded.
      ["role.created", await createRole(interviewer, { title: "" })],
    ] as const;
    for (const [, result] of attempts) {
      expect(result).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    }
    const refusals = (await auditEvents()).slice(before);
    expect(refusals.map((e) => [e.action, e.outcome, e.actorUserId])).toEqual(
      attempts.map(([action]) => [action, "refused", interviewer.userId]),
    );
    expect(await getDb().select().from(role)).toHaveLength(1);
    expect(await versions(r.id)).toHaveLength(1);

    expect((await listRoles(interviewer)).map((x) => x.id)).toEqual([r.id]);
    expect((await getRole(interviewer, r.id))!.role.currentVersion.definition.stages).toHaveLength(6);
  });

  it("E02-REQ-50: an admin holds every hiring manager permission and can do each role action", async () => {
    const { admin } = await people();
    for (const p of ROLE_PERMISSIONS.hiring_manager) expect(ROLE_PERMISSIONS.admin).toContain(p);
    expect(permissions).toContain("role.manage");
    const r = await openRole(admin);
    const def = await current(r.id);
    expect(await updateRole(admin, r.id, { title: "Youth Director", worksWithMinors: true })).toMatchObject({ ok: true });
    expect(await saveStages(admin, r.id, withStages(def, [...def.stages, { id: uuidv7(), name: "Reference check" }]))).toMatchObject({ ok: true });
    expect(await changeRoleStatus(admin, r.id, { to: "on_hold" })).toMatchObject({ ok: true });
    expect(await changeRoleStatus(admin, r.id, { to: "closed", attachmentCount: 0 })).toMatchObject({ ok: true });
    expect(await listRoles(admin)).toHaveLength(1);
    expect(await getRole(admin, r.id)).not.toBeNull();
    expect((await auditEvents()).every((e) => e.outcome === "allowed")).toBe(true);
  });

  it("unknown or malformed role ids: null on read (no event), not_found on change", async () => {
    const { hm } = await people();
    expect(await getRole(hm, uuidv7())).toBeNull();
    expect(await getRole(hm, "not-a-uuid")).toBeNull();
    expect(await changeRoleStatus(hm, uuidv7(), { to: "open" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).filter((e) => e.outcome === "allowed")).toHaveLength(0);
  });

  it("E02-REQ-42, AD-15: role events carry ids, enum values and counts only — never the title", async () => {
    const { hm, interviewer } = await people();
    const r = await openRole(hm, "Worship Director Secret Title", { worksWithMinors: true });
    const def = await current(r.id);
    await updateRole(hm, r.id, { title: "Another Secret Title", worksWithMinors: true });
    await saveStages(hm, r.id, withStages(def, [...def.stages, { id: uuidv7(), name: "Secret Stage Name" }]));
    await changeRoleStatus(hm, r.id, { to: "closed", attachmentCount: 4 });
    await listRoles(hm);
    await getRole(interviewer, r.id);
    await createRole(interviewer, { title: "Refused Secret", worksWithMinors: false });

    const events = await auditEvents();
    expect(new Set(events.map((e) => e.action))).toEqual(
      new Set(["role.created", "role.status_changed", "role.updated", "role.stages_changed", "role.listed", "role.viewed"]),
    );
    const enums = new Set<string>([
      ...roleStatuses,
      ...applicationOrigins,
      ...historyKinds,
      ...permissions,
      "title",
      "worksWithMinors",
    ]);
    for (const e of events) {
      expect(nonIdDetails(e.details, enums), `${e.action} ${JSON.stringify(e.details)}`).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Secret/);
    }
    const status = events.filter((e) => e.action === "role.status_changed").map((e) => e.details);
    expect(status).toEqual([
      { from: "draft", to: "open" },
      { from: "open", to: "closed", attachmentCount: 4, declinedCount: 0, declinedApplicationIds: [] },
    ]);
    const [listed] = events.filter((e) => e.action === "role.listed");
    expect(listed.details).toEqual({ count: 1 });
  });

  it("only one unlocked setup version can exist per role (database index)", async () => {
    const { hm } = await people();
    const created = await createRole(hm, { title: "Custodian", worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const def = await current(created.data.id);
    await expect(
      getDb().insert(roleSetupVersion).values({ id: uuidv7(), roleId: created.data.id, version: 2, definition: def, createdBy: hm.userId }),
    ).rejects.toThrow();
    const rows = await getDb().select().from(roleSetupVersion).where(and(eq(roleSetupVersion.roleId, created.data.id)));
    expect(rows).toHaveLength(1);
  });
});
