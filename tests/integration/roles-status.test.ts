// Status changes and closing a role.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { recordHire } from "@/data/access/moves";
import { changeRoleStatus, createRole, getRole, listRoles, saveStages, updateRole } from "@/data/access/roles";
import { roleStatuses, ROLE_STATUS_CHANGES, type RoleStatus } from "@/data/hiring/model";
import { application, role, roleSetupVersion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, openRole } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { people, versions, current, withStages, decline, suiteHooks } from "./roles-setup";

describe("roles", () => {
  suiteHooks();

  describe("E02-REQ-03, 46: status changes follow the diagram", () => {
    const pairs: [RoleStatus, RoleStatus][] = [];
    for (const from of roleStatuses) for (const to of roleStatuses) if (from !== to) pairs.push([from, to]);

    for (const [from, to] of pairs) {
      const allowed = ROLE_STATUS_CHANGES[from].includes(to);
      it(`${from} → ${to}: ${allowed ? "applies" : "refused"}`, async () => {
        const { hm } = await people();
        const created = await createRole(hm, { title: "Custodian", worksWithMinors: false });
        if (!created.ok) throw new Error("create failed");
        const id = created.data.id;
        if (from !== "draft") {
          await getDb().update(roleSetupVersion).set({ lockedAt: new Date() }).where(eq(roleSetupVersion.roleId, id));
          const ended = from === "filled" || from === "closed";
          await getDb().update(role).set({ status: from, attachmentCount: ended ? 1 : null }).where(eq(role.id, id));
        }
        const result = await changeRoleStatus(hm, id, { to, attachmentCount: 3 });
        const [after] = await getDb().select().from(role).where(eq(role.id, id));
        if (allowed) {
          expect(result).toMatchObject({ ok: true, data: { from, to } });
          expect(after.status).toBe(to);
        } else {
          expect(result).toMatchObject({ ok: false, error: { code: "status_not_allowed" } });
          expect(after.status).toBe(from);
        }
      });
    }

    it("the diagram is exactly the plan's", () => {
      expect(ROLE_STATUS_CHANGES).toEqual({
        draft: ["open"],
        open: ["on_hold", "filled", "closed"],
        on_hold: ["open", "closed"],
        closed: ["open"],
        filled: [],
      });
    });
  });

  it("E02-REQ-41, OKR-3: Filled needs the count; with 2 the role is Filled and lists 2", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const missing = await changeRoleStatus(hm, r.id, { to: "filled" });
    expect(missing).toMatchObject({ ok: false, error: { code: "attachment_count_required", fields: { attachmentCount: expect.any(String) } } });
    expect(await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: "   " })).toMatchObject({
      ok: false,
      error: { code: "attachment_count_required" },
    });
    for (const bad of ["2.5", "-1", "two", "0x10", "1e2"]) {
      expect(await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: bad })).toMatchObject({
        ok: false,
        error: { code: "invalid_input", fields: { attachmentCount: "Enter a whole number, 0 or more." } },
      });
    }
    expect((await getRole(hm, r.id))!.role.status).toBe("open");

    const filled = await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: "2" });
    expect(filled).toMatchObject({ ok: true, data: { to: "filled", role: { attachmentCount: 2 } } });
    expect((await listRoles(hm)).find((x) => x.id === r.id)).toMatchObject({ status: "filled", attachmentCount: 2 });
    const event = (await auditEvents()).filter((e) => e.action === "role.status_changed").at(-1)!;
    expect(event.details).toEqual({ from: "open", to: "filled", attachmentCount: 2, declinedCount: 0, declinedApplicationIds: [] });

    const closedRole = await openRole(hm, "Custodian");
    expect(await changeRoleStatus(hm, closedRole.id, { to: "closed", attachmentCount: 0 })).toMatchObject({
      ok: true,
      data: { role: { status: "closed", attachmentCount: 0 } },
    });
  });

  it("E02-REQ-49: marking Filled with 3 open and 1 hired declines the 3 with one reason, records who and when, leaves Hired alone", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const open = [
      await addCandidateOk(hm, r.id, { name: "Ana Cruz" }),
      await addCandidateOk(hm, r.id, { name: "Ben Hale" }),
      await addCandidateOk(hm, r.id, { name: "Cy Moss" }),
    ];
    const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera" });
    await recordHire(hm, sam, { reason: "Consistory vote", startDate: HIRE_START });
    expect((await getRole(hm, r.id))!.role.openCount).toBe(3);

    // Reason blank with open applications: field error, nothing changed.
    for (const declineReason of [undefined, "   "]) {
      expect(await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: "2", declineReason })).toMatchObject({
        ok: false,
        error: { code: "decline_reason_required", fields: { declineReason: expect.any(String) } },
      });
    }
    expect(await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: "2", declineReason: "x".repeat(501) })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { declineReason: "Keep the reason under 500 characters." } },
    });
    expect((await getRole(hm, r.id))!.role).toMatchObject({ status: "open", openCount: 3, closedAt: null });

    const result = await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: "2", declineReason: " Position filled. " });
    expect(result).toMatchObject({ ok: true, data: { to: "filled" } });
    const rows = await getDb().select().from(application).where(eq(application.roleId, r.id));
    for (const id of open) {
      expect(rows.find((x) => x.id === id)).toMatchObject({ outcome: "declined", outcomeReason: "Position filled.", decidedAt: expect.any(Date) });
      const history = (await getApplication(hm, id))!.history;
      expect(history[0]).toMatchObject({ kind: "declined", actorName: "Hana Manager", from: "Applied", reason: "Position filled." });
    }
    expect(rows.find((x) => x.id === sam)).toMatchObject({ outcome: "hired", outcomeReason: "Consistory vote" });

    const filled = (await getRole(hm, r.id))!.role;
    expect(filled).toMatchObject({
      status: "filled",
      attachmentCount: 2,
      closedByName: "Hana Manager",
      closeOutReason: "Position filled.",
      closeOutDeclinedCount: 3,
      openCount: 0,
    });
    expect(filled.closedAt).toBeInstanceOf(Date);
    const event = (await auditEvents()).filter((e) => e.action === "role.status_changed").at(-1)!;
    expect(event.details).toEqual({ from: "open", to: "filled", attachmentCount: 2, declinedCount: 3, declinedApplicationIds: open });
  });

  it("E02-REQ-49: Closed declines the open applications too; reopening the role clears who, when and the reason", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const a = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    expect(await changeRoleStatus(hm, r.id, { to: "closed", attachmentCount: 0, declineReason: "Search paused." })).toMatchObject({ ok: true });
    expect((await getRole(hm, r.id))!.role).toMatchObject({ status: "closed", closeOutDeclinedCount: 1, closeOutReason: "Search paused." });
    expect(await changeRoleStatus(hm, r.id, { to: "open" })).toMatchObject({ ok: true });
    expect((await getRole(hm, r.id))!.role).toMatchObject({
      status: "open",
      attachmentCount: null,
      closedAt: null,
      closedByName: null,
      closeOutReason: null,
      closeOutDeclinedCount: null,
    });
    const [row] = await getDb().select().from(application).where(eq(application.id, a));
    expect(row.outcome).toBe("declined");

    // With no open applications no reason is needed.
    const empty = await openRole(hm, "Custodian");
    expect(await changeRoleStatus(hm, empty.id, { to: "filled", attachmentCount: 1 })).toMatchObject({
      ok: true,
      data: { role: { closeOutDeclinedCount: 0, closeOutReason: null, closedByName: "Hana Manager" } },
    });
  });

  it("role details: title and flags save on an Open role with no new version; a Filled role refuses", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const saved = await updateRole(hm, r.id, { title: "Youth Director", worksWithMinors: false });
    expect(saved).toMatchObject({ ok: true, data: { title: "Youth Director", status: "open" } });
    expect(await versions(r.id)).toHaveLength(1);
    const [updated] = (await auditEvents()).filter((e) => e.action === "role.updated");
    expect(updated).toMatchObject({ recordId: r.id, outcome: "allowed", details: { fields: ["title"] } });

    // The same values again: no event.
    await updateRole(hm, r.id, { title: "Youth Director", worksWithMinors: false });
    expect((await auditEvents()).filter((e) => e.action === "role.updated")).toHaveLength(1);

    await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: 0 });
    const refused = await updateRole(hm, r.id, { title: "Other", worksWithMinors: false });
    expect(refused).toMatchObject({ ok: false, error: { code: "role_filled" } });
    const def = await current(r.id);
    expect(await saveStages(hm, r.id, withStages(def, def.stages.slice(0, 3)))).toMatchObject({ ok: false, error: { code: "role_filled" } });
  });

  it("reopening a Closed role leaves Declined applications Declined", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const a = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const b = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await decline(a);
    await decline(b);
    await changeRoleStatus(hm, r.id, { to: "closed", attachmentCount: 1 });
    const reopened = await changeRoleStatus(hm, r.id, { to: "open" });
    expect(reopened).toMatchObject({ ok: true, data: { from: "closed", to: "open", role: { status: "open", attachmentCount: null } } });
    const rows = await getDb().select().from(application).where(eq(application.roleId, r.id));
    expect(rows.map((x) => x.outcome)).toEqual(["declined", "declined"]);
  });
});
