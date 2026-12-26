import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { archiveCandidate, getApplication } from "@/data/access/candidates";
import { declineApplication, moveStage, reopenApplication } from "@/data/access/moves";
import { writeNote } from "@/data/access/notes";
import { getReport } from "@/data/access/reports";
import { changeRoleStatus, changeStage, getRole, saveStages } from "@/data/access/roles";
import { application, roleSetupVersion } from "@/data/hiring/schema";
import { needsYouFactsTx } from "@/data/hiring/needs-you-facts";
import { notesToWriteTx } from "@/data/hiring/notes-to-write";
import { saveStepsTx } from "@/data/hiring/step-setup";
import { message } from "@/data/comms/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Story 17.4: stages belong to the role, and quick changes to them. */

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm);
  const stages = (await getRole(hm, role.id))!.role.currentVersion.definition.stages;
  return { hm, chad, role, stages };
}

async function row(id: string) {
  const [found] = await getDb().select().from(application).where(eq(application.id, id));
  return found;
}

const names = async (hm: Parameters<typeof getRole>[0], roleId: string) =>
  (await getRole(hm, roleId))!.role.currentVersion.definition.stages.map((s) => s.name);

async function change(hm: Parameters<typeof changeStage>[0], roleId: string, input: unknown) {
  const result = await changeStage(hm, roleId, input);
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

describe("story 17.4: stages belong to the role", () => {
  beforeEach(resetDatabase);

  it("someone who applied under version 1 moves into a stage added in version 3; their steps and answers setup is unchanged", async () => {
    const { hm, role, stages } = await setup();
    const questionnaire = {
      id: uuidv7(),
      kind: "questionnaire" as const,
      title: "About you",
      instructions: "",
      openOnApply: true,
      questions: [{ id: uuidv7(), label: "Why this role?", help: "", required: true, long: true }],
    };
    await getDb().transaction((tx) => saveStepsTx(tx, role.id, hm.userId, { candidateSteps: [questionnaire], formQuestions: [] }));
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    const before = (await getApplication(hm, sam))!;
    await change(hm, role.id, { kind: "rename", stageId: stages[1].id, from: "Interview", name: "First interview" });
    const added = await change(hm, role.id, { kind: "add", name: "Reference check", afterStageId: stages[1].id });
    await getDb().transaction((tx) => saveStepsTx(tx, role.id, hm.userId, { candidateSteps: [], formQuestions: [] }));
    expect(await moveStage(hm, sam, { stageId: added.stage!.id })).toMatchObject({ ok: true });

    const after = (await getApplication(hm, sam))!;
    expect(after.stage).toEqual({ stageId: added.stage!.id, name: "Reference check", removed: false });
    expect(after.setupVersion).toBe(before.setupVersion);
    expect(after.currentSetupVersion).toBeGreaterThan(after.setupVersion);
    expect(after.steps).toEqual(before.steps);
    const [own] = await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.id, (await row(sam)).setupVersionId));
    expect(own.definition.candidateSteps).toEqual([questionnaire]);
    expect((await names(hm, role.id)).slice(0, 4)).toEqual(["Applied", "First interview", "Reference check", "Committee review"]);
  });

  it("removing a stage moves active and archived people in one go, with history, ids in the audit and no message", async () => {
    const { hm, role, stages } = await setup();
    const review = stages[2];
    const ana = await addCandidateOk(hm, role.id, { name: "Ana Cruz" });
    const ben = await addCandidateOk(hm, role.id, { name: "Ben Hale" });
    const cal = await addCandidateOk(hm, role.id, { name: "Cal Ended" });
    for (const id of [ana, ben, cal]) await moveStage(hm, id, { stageId: review.id });
    await archiveCandidate(hm, ben);
    await declineApplication(hm, cal, { reason: "Not this time" });

    expect(await changeStage(hm, role.id, { kind: "remove", stageId: review.id, expected: 2 })).toMatchObject({
      ok: false,
      error: { code: "stage_in_use", details: { count: "2", archived: "1" } },
    });
    expect(await changeStage(hm, role.id, { kind: "remove", stageId: review.id, toStageId: stages[1].id, expected: 1 })).toMatchObject({
      ok: false,
      error: { code: "stage_count_changed" },
    });
    expect((await row(ana)).stageId).toBe(review.id);

    const done = await change(hm, role.id, { kind: "remove", stageId: review.id, toStageId: stages[1].id, expected: 2 });
    expect(done.moved.map((m) => m.applicationId).sort()).toEqual([ana, ben].sort());
    for (const id of [ana, ben]) expect((await row(id)).stageId).toBe(stages[1].id);
    expect((await row(cal)).stageId).toBe(review.id);
    expect((await getApplication(hm, ana))!.history[0]).toMatchObject({
      kind: "stage_changed",
      from: "Committee review",
      to: "Interview",
      reason: "Stage removed: Committee review",
      actorName: "Hana Manager",
    });
    expect((await getApplication(hm, cal))!.stage).toMatchObject({ name: "Committee review", removed: true });
    const event = (await auditEvents()).filter((e) => e.action === "role.stages_changed").at(-1)!;
    expect(event.details).toMatchObject({ movedCount: 2, movedApplicationIds: expect.arrayContaining([ana, ben]) });
    expect(JSON.stringify(event.details)).not.toContain("Committee review");
    expect(await getDb().select().from(message)).toHaveLength(0);
  });

  it("someone reopened into a removed stage shows it and can be moved out, with a reason", async () => {
    const { hm, role, stages } = await setup();
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    await moveStage(hm, sam, { stageId: stages[2].id });
    await declineApplication(hm, sam, { reason: "Not this time" });
    await change(hm, role.id, { kind: "remove", stageId: stages[2].id });
    await reopenApplication(hm, sam, { reason: "Declined by mistake" });
    expect((await getApplication(hm, sam))!.stage).toMatchObject({ name: "Committee review", removed: true });
    expect(await moveStage(hm, sam, { stageId: stages[2].id })).toMatchObject({ ok: false, error: { code: "stage_not_available" } });
    expect(await moveStage(hm, sam, { stageId: stages[3].id, reason: "That stage is gone" })).toMatchObject({ ok: true });
  });

  it("a move racing a removal never leaves someone in the removed stage", async () => {
    const { hm, role, stages } = await setup();
    const review = stages[2];
    const ids = [];
    for (const name of ["Ana", "Ben", "Cal", "Dee"]) ids.push(await addCandidateOk(hm, role.id, { name }));
    await moveStage(hm, ids[0], { stageId: review.id });
    const [removal, ...moves] = await Promise.all([
      changeStage(hm, role.id, { kind: "remove", stageId: review.id, toStageId: stages[1].id }),
      ...ids.slice(1).map((id) => moveStage(hm, id, { stageId: review.id })),
    ]);
    expect(removal.ok).toBe(true);
    for (const m of moves) if (!m.ok) expect(m.error.code).toBe("stage_not_available");
    for (const id of ids) expect((await row(id)).stageId).not.toBe(review.id);
  });

  it("needs you and notes to write follow the role's stages, and a removal move is not staff activity", async () => {
    const { hm, chad, role, stages } = await setup();
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    const added = await change(hm, role.id, { kind: "add", name: "Reference check" });
    await moveStage(hm, sam, { stageId: added.stage!.id });
    const facts = async () => (await getDb().transaction((tx) => needsYouFactsTx(tx, role.id, [sam]))).get(sam)!;
    const toWrite = () => getDb().transaction((tx) => notesToWriteTx(tx, chad.userId));
    expect(await facts()).toMatchObject({ stageIndex: 6, stageCount: 7 });
    expect(await toWrite()).toMatchObject([{ applicationId: sam, stageName: "Reference check" }]);

    await writeNote(chad, sam, { body: "Met them" });
    expect(await toWrite()).toEqual([]);
    const staffAt = (await facts()).lastStaffActionAt;
    await change(hm, role.id, { kind: "remove", stageId: added.stage!.id, toStageId: stages[5].id, expected: 1 });
    expect(await facts()).toMatchObject({ stageIndex: 5, stageCount: 6, lastStaffActionAt: staffAt });
    // Moved by the removal, not onward: the note already written still counts.
    expect(await toWrite()).toEqual([]);
  });

  it("reports use the newest name and keep a removed stage's history", async () => {
    const { hm, role, stages } = await setup();
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera" });
    await moveStage(hm, sam, { stageId: stages[2].id });
    await change(hm, role.id, { kind: "rename", stageId: stages[1].id, from: "Interview", name: "First interview" });
    await change(hm, role.id, { kind: "remove", stageId: stages[2].id, toStageId: stages[1].id, expected: 1 });
    const { report } = await getReport(hm, { roleId: role.id });
    expect(report.stages.map((s) => [s.name, s.reached, s.still])).toEqual([
      ["Applied", 1, 0],
      ["First interview", 1, 1],
      ["Committee review", 1, 0],
    ]);
  });

  it("two people editing: a change applies to the newest stages; the same stage changed meanwhile is refused", async () => {
    const { hm, role, stages } = await setup();
    await change(hm, role.id, { kind: "add", name: "Reference check" });
    await change(hm, role.id, { kind: "rename", stageId: stages[1].id, from: "Interview", name: "Phone call" });
    expect((await names(hm, role.id)).at(-1)).toBe("Reference check");
    expect(await changeStage(hm, role.id, { kind: "rename", stageId: stages[1].id, from: "Interview", name: "Lunch" })).toMatchObject({
      ok: false,
      error: { code: "stale_setup", message: 'Someone else renamed this stage to "Phone call". Nothing was changed.' },
    });
    // The Setup editor, loaded before those changes, is refused too.
    const definition = (await getRole(hm, role.id))!.role.currentVersion.definition;
    expect(await saveStages(hm, role.id, { ...definition, stages: stages.slice(0, 3) }, { loaded: stages })).toMatchObject({
      ok: false,
      error: { code: "stale_setup" },
    });
  });

  it("add, move, undo and the limits: duplicate name, the last stage, filled roles, interviewers", async () => {
    const { hm, chad, role, stages } = await setup();
    expect(await changeStage(hm, role.id, { kind: "add", name: "applied" })).toMatchObject({ ok: false, error: { message: 'There is already a stage called "applied".' } });
    const added = await change(hm, role.id, { kind: "add", name: "Reference check", afterStageId: null });
    expect((await names(hm, role.id))[0]).toBe("Reference check");
    await change(hm, role.id, { kind: "move", stageId: added.stage!.id, by: 1 });
    expect((await names(hm, role.id))[1]).toBe("Reference check");
    const removed = await change(hm, role.id, { kind: "remove", stageId: added.stage!.id, expected: 0 });
    await change(hm, role.id, { kind: "restore", stage: removed.stage, index: removed.index });
    expect((await names(hm, role.id))[1]).toBe("Reference check");

    await expect(changeStage(chad, role.id, { kind: "add", name: "Nope" })).resolves.toMatchObject({ ok: false, error: { code: "forbidden" } });

    for (const stage of [...stages.slice(1), added.stage!]) await change(hm, role.id, { kind: "remove", stageId: stage.id });
    expect(await changeStage(hm, role.id, { kind: "remove", stageId: stages[0].id })).toMatchObject({ ok: false, error: { code: "last_stage" } });
    await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0 });
    expect(await changeStage(hm, role.id, { kind: "add", name: "Late" })).toMatchObject({ ok: false, error: { code: "role_filled" } });
  });
});
