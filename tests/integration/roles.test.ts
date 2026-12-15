import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate, getApplication } from "@/src/access/candidates";
import { recordHire } from "@/src/access/moves";
import { changeRoleStatus, createRole, getRole, listRoles, saveStages, updateRole } from "@/src/access/roles";
import { ROLE_PERMISSIONS, permissions } from "@/src/identity/permissions";
import { applicationOrigins, historyKinds, roleStatuses, ROLE_STATUS_CHANGES, type RoleStatus } from "@/src/hiring/model";
import { application, role, roleSetupVersion } from "@/src/hiring/schema";
import { DEFAULT_STAGE_NAMES, type SetupDefinition } from "@/src/hiring/setup-definition";
import { getDb } from "@/src/platform/db";
import { v7 as uuidv7 } from "uuid";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

async function versions(roleId: string) {
  return getDb()
    .select()
    .from(roleSetupVersion)
    .where(eq(roleSetupVersion.roleId, roleId))
    .orderBy(roleSetupVersion.version);
}

async function current(roleId: string): Promise<SetupDefinition> {
  const all = await versions(roleId);
  return all.at(-1)!.definition;
}

const withStages = (def: SetupDefinition, stages: SetupDefinition["stages"]): SetupDefinition => ({ ...def, stages });

/** Story 2.3 owns outcomes; tests seed them directly. */
async function decline(applicationId: string) {
  await getDb()
    .update(application)
    .set({ outcome: "declined", outcomeReason: "Seeded for the test", decidedAt: new Date() })
    .where(eq(application.id, applicationId));
}

async function moveTo(applicationId: string, stageId: string) {
  await getDb().update(application).set({ stageId }).where(eq(application.id, applicationId));
}

describe("roles", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-01, 02, 04: creates a Draft role with both flags and an unlocked v1 of the six default stages", async () => {
    const { hm } = await people();
    const result = await createRole(hm, { title: "  Youth Pastor ", ministerial: true, worksWithMinors: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ title: "Youth Pastor", status: "draft", ministerial: true, worksWithMinors: true, openedAt: null });
    const [v1] = await versions(result.data.id);
    expect(v1).toMatchObject({ version: 1, lockedAt: null });
    expect(v1.definition.formatVersion).toBe(1);
    expect(v1.definition.stages.map((s) => s.name)).toEqual([...DEFAULT_STAGE_NAMES]);
    const created = (await auditEvents()).filter((e) => e.action === "role.created");
    expect(created).toEqual([
      expect.objectContaining({ actorUserId: hm.userId, outcome: "allowed", recordType: "role", recordId: result.data.id }),
    ]);
    expect(created[0].details).toMatchObject({ status: "draft", ministerial: true, worksWithMinors: true, setupVersion: 1, stageCount: 6 });
  });

  it("an empty title is a field error: nothing saved, no event", async () => {
    const { hm } = await people();
    const result = await createRole(hm, { title: "   ", ministerial: false, worksWithMinors: false });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { title: "Enter a title." } } });
    expect(await getDb().select().from(role)).toHaveLength(0);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("E02-REQ-05: Draft stage edits (rename, add, remove, reorder) save in order into v1, no new version", async () => {
    const { hm } = await people();
    const created = await createRole(hm, { title: "Youth Pastor", ministerial: false, worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const id = created.data.id;
    const def = await current(id);
    const [applied, interview, review, committee, vote, consistory] = def.stages;
    const reference = { id: uuidv7(), name: "Reference check" };
    const next = withStages(def, [
      applied,
      { ...interview, name: "First interview" },
      reference,
      consistory,
      vote,
      review,
      // committee interview removed
    ]);
    expect(await saveStages(hm, id, next)).toMatchObject({ ok: true, data: { changed: true, version: { version: 1 } } });
    const all = await versions(id);
    expect(all).toHaveLength(1);
    expect(all[0].lockedAt).toBeNull();
    expect(all[0].definition.stages.map((s) => s.name)).toEqual([
      "Applied",
      "First interview",
      "Reference check",
      "Consistory vote",
      "Committee vote",
      "Committee review",
    ]);
    expect(all[0].definition.stages.find((s) => s.name === "First interview")!.id).toBe(interview.id);
    expect(all[0].definition.stages.some((s) => s.id === committee.id)).toBe(false);
    const events = (await auditEvents()).filter((e) => e.action === "role.stages_changed");
    expect(events).toHaveLength(1);
    expect(events[0].details).toMatchObject({ fromVersion: 1, toVersion: 1, stageCount: 6 });
  });

  it("E02-REQ-05: empty or duplicate (any case) names, no stages and more than 20 stages are refused", async () => {
    const { hm } = await people();
    const created = await createRole(hm, { title: "Youth Pastor", ministerial: false, worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const id = created.data.id;
    const def = await current(id);
    const cases: SetupDefinition[] = [
      withStages(def, [{ ...def.stages[0], name: "  " }, ...def.stages.slice(1)]),
      withStages(def, [...def.stages, { id: uuidv7(), name: "applied" }]),
      withStages(def, []),
      withStages(def, Array.from({ length: 21 }, (_, i) => ({ id: uuidv7(), name: `Stage ${i + 1}` }))),
    ];
    for (const bad of cases) {
      const result = await saveStages(hm, id, bad);
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_stages" } });
    }
    const duplicate = await saveStages(hm, id, cases[1]);
    expect(duplicate).toMatchObject({ ok: false, error: { message: 'There is already a stage called "applied".' } });
    expect((await current(id)).stages).toEqual(def.stages);
    expect((await auditEvents()).filter((e) => e.action === "role.stages_changed")).toHaveLength(0);
  });

  it("E02-REQ-06, 08, 07: opening locks v1; a later stage change inserts v2; candidates keep the version they joined", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const [v1] = await versions(r.id);
    expect(v1.lockedAt).toBeInstanceOf(Date);
    const listed = (await listRoles(hm)).find((x) => x.id === r.id)!;
    expect(listed.openedAt).toEqual(v1.lockedAt);

    const a = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const def = await current(r.id);
    const added = await saveStages(hm, r.id, withStages(def, [...def.stages, { id: uuidv7(), name: "Reference check" }]));
    expect(added).toMatchObject({ ok: true, data: { changed: true, previousVersion: 1, version: { version: 2 } } });
    const all = await versions(r.id);
    expect(all.map((v) => v.version)).toEqual([1, 2]);
    expect(all[1].lockedAt).toBeInstanceOf(Date);
    expect(all[0].definition.stages).toHaveLength(6);

    const b = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    const rows = await getDb().select().from(application).where(eq(application.roleId, r.id));
    const byId = new Map(rows.map((x) => [x.id, x]));
    expect(byId.get(a)).toMatchObject({ setupVersionId: all[0].id, stageId: all[0].definition.stages[0].id });
    expect(byId.get(b)).toMatchObject({ setupVersionId: all[1].id, stageId: all[1].definition.stages[0].id });
    const event = (await auditEvents()).filter((e) => e.action === "role.stages_changed").at(-1)!;
    expect(event.details).toMatchObject({ setupVersionId: all[1].id, fromVersion: 1, toVersion: 2, stageCount: 7 });

    // Saving the same stages again changes nothing.
    expect(await saveStages(hm, r.id, all[1].definition)).toMatchObject({ ok: true, data: { changed: false } });
    expect(await versions(r.id)).toHaveLength(2);
  });

  it("E02-REQ-09: removing a stage with an open current-version application is refused; only ended ones: allowed", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const review = def.stages[2];
    const one = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const two = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(one, review.id);
    await moveTo(two, review.id);

    const without = withStages(def, def.stages.filter((s) => s.id !== review.id));
    const refused = await saveStages(hm, r.id, without);
    expect(refused).toMatchObject({
      ok: false,
      error: { code: "stage_in_use", message: `Can't remove "Committee review": 2 candidates are in it. Move them first.` },
    });
    expect(await versions(r.id)).toHaveLength(1);

    await decline(one);
    expect(await saveStages(hm, r.id, without)).toMatchObject({
      ok: false,
      error: { message: `Can't remove "Committee review": 1 candidate is in it. Move them first.` },
    });
    await decline(two);
    expect(await saveStages(hm, r.id, without)).toMatchObject({ ok: true, data: { version: { version: 2 } } });
  });

  it("E07-REQ-107: the refusal gives the archived count when archived candidates are in the stage", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const review = def.stages[2];
    const one = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const two = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(one, review.id);
    await moveTo(two, review.id);
    await archiveCandidate(hm, two);
    const refused = await saveStages(hm, r.id, withStages(def, def.stages.filter((s) => s.id !== review.id)));
    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: "stage_in_use",
        message: `Can't remove "Committee review": 2 candidates are in it, 1 of them archived. Move them, or unarchive and move the archived one, first.`,
      },
    });
    const page = (await getRole(hm, r.id))!;
    expect(page.role.archivedOnCurrentVersionByStage[review.id]).toBe(1);
  });

  it("newest stage name and removed stage name: v1 applications show the current name, or the old name with v1", async () => {
    const { hm } = await people();
    const r = await openRole(hm);
    const def1 = await current(r.id);
    const interview = def1.stages[1];
    const committeeInterview = def1.stages[3];
    const inInterview = await addCandidateOk(hm, r.id, { name: "Ana Cruz" });
    const inCommittee = await addCandidateOk(hm, r.id, { name: "Ben Hale" });
    await moveTo(inInterview, interview.id);
    await moveTo(inCommittee, committeeInterview.id);

    // While v1 is current, its open application keeps Committee interview from being removed.
    const renamed = def1.stages.filter((s) => s.id !== committeeInterview.id).map((s) => (s.id === interview.id ? { ...s, name: "First interview" } : s));
    expect(await saveStages(hm, r.id, withStages(def1, renamed))).toMatchObject({ ok: false, error: { code: "stage_in_use" } });

    // v2 adds a stage; v3 renames Interview and removes Committee interview (its application is on v1, so allowed).
    const reference = { id: uuidv7(), name: "Reference check" };
    expect(await saveStages(hm, r.id, withStages(def1, [...def1.stages, reference]))).toMatchObject({ ok: true, data: { version: { version: 2 } } });
    expect(await saveStages(hm, r.id, withStages(def1, [...renamed, reference]))).toMatchObject({ ok: true, data: { version: { version: 3 } } });

    const page = (await getRole(hm, r.id))!;
    const label = (id: string) => page.applications.find((a) => a.id === id)!.stage;
    expect(label(inInterview)).toEqual({ stageId: interview.id, name: "First interview", versionTag: null });
    expect(label(inCommittee)).toEqual({ stageId: committeeInterview.id, name: "Committee interview", versionTag: 1 });
    const profile = (await getApplication(hm, inCommittee))!;
    expect(profile.stage).toMatchObject({ name: "Committee interview", versionTag: 1 });
    expect(profile.setupVersion).toBe(1);
    expect((await getApplication(hm, inInterview))!.stage).toMatchObject({ name: "First interview", versionTag: null });
  });

  describe("E02-REQ-03, 46: status changes follow the diagram", () => {
    const pairs: [RoleStatus, RoleStatus][] = [];
    for (const from of roleStatuses) for (const to of roleStatuses) if (from !== to) pairs.push([from, to]);

    for (const [from, to] of pairs) {
      const allowed = ROLE_STATUS_CHANGES[from].includes(to);
      it(`${from} → ${to}: ${allowed ? "applies" : "refused"}`, async () => {
        const { hm } = await people();
        const created = await createRole(hm, { title: "Custodian", ministerial: false, worksWithMinors: false });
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
    const saved = await updateRole(hm, r.id, { title: "Youth Director", ministerial: true, worksWithMinors: false });
    expect(saved).toMatchObject({ ok: true, data: { title: "Youth Director", ministerial: true, status: "open" } });
    expect(await versions(r.id)).toHaveLength(1);
    const [updated] = (await auditEvents()).filter((e) => e.action === "role.updated");
    expect(updated).toMatchObject({ recordId: r.id, outcome: "allowed", details: { fields: ["title", "ministerial"] } });

    // The same values again: no event.
    await updateRole(hm, r.id, { title: "Youth Director", ministerial: true, worksWithMinors: false });
    expect((await auditEvents()).filter((e) => e.action === "role.updated")).toHaveLength(1);

    await changeRoleStatus(hm, r.id, { to: "filled", attachmentCount: 0 });
    const refused = await updateRole(hm, r.id, { title: "Other", ministerial: false, worksWithMinors: false });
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

  it("E02-REQ-43, INV-1, INV-9: an interviewer's changes are refused and recorded; reads work", async () => {
    const { hm, interviewer } = await people();
    const r = await openRole(hm);
    const def = await current(r.id);
    const before = (await auditEvents()).length;

    const attempts = [
      ["role.created", await createRole(interviewer, { title: "Sneaky", ministerial: false, worksWithMinors: false })],
      ["role.updated", await updateRole(interviewer, r.id, { title: "Sneaky", ministerial: false, worksWithMinors: false })],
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
    expect(await updateRole(admin, r.id, { title: "Youth Director", ministerial: true, worksWithMinors: true })).toMatchObject({ ok: true });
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
    const r = await openRole(hm, "Worship Director Secret Title", { ministerial: true });
    const def = await current(r.id);
    await updateRole(hm, r.id, { title: "Another Secret Title", ministerial: false, worksWithMinors: true });
    await saveStages(hm, r.id, withStages(def, [...def.stages, { id: uuidv7(), name: "Secret Stage Name" }]));
    await changeRoleStatus(hm, r.id, { to: "closed", attachmentCount: 4 });
    await listRoles(hm);
    await getRole(interviewer, r.id);
    await createRole(interviewer, { title: "Refused Secret", ministerial: false, worksWithMinors: false });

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
      "ministerial",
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
    const created = await createRole(hm, { title: "Custodian", ministerial: false, worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    const def = await current(created.data.id);
    await expect(
      getDb().insert(roleSetupVersion).values({ id: uuidv7(), roleId: created.data.id, version: 2, definition: def, createdBy: hm.userId }),
    ).rejects.toThrow();
    const rows = await getDb().select().from(roleSetupVersion).where(and(eq(roleSetupVersion.roleId, created.data.id)));
    expect(rows).toHaveLength(1);
  });
});
