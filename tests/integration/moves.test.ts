// Ratings, stage moves and outcomes.

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { declineApplication, moveStage, recordHire, recordWithdrawal, reopenApplication, setRating } from "@/data/access/moves";
import { editNote, writeNote } from "@/data/access/notes";
import { changeRoleStatus, getRole, saveStages } from "@/data/access/roles";
import { roleSetupVersion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { setup, row, REASON_REQUIRED } from "./moves-setup";

describe("ratings", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-25, 26: the hiring manager rates Sam Top candidate: profile, list and history; same rating records nothing", async () => {
    const { hm, role, sam } = await setup();
    const ben = await addCandidateOk(hm, role.id, { name: "Ben Hale" });
    await setRating(hm, ben, { rating: "strong" });
    expect(await setRating(hm, sam, { rating: "top_candidate" })).toEqual({ ok: true, data: { changed: true, rating: "top_candidate" } });

    const profile = (await getApplication(hm, sam))!;
    expect(profile.rating).toBe("top_candidate");
    expect(profile.history[0]).toMatchObject({ kind: "rating_changed", actorName: "Hana Manager", from: null, to: "Top candidate" });
    const list = (await getRole(hm, role.id))!.applications;
    expect(list.map((a) => [a.name, a.rating])).toEqual([
      ["Sam Rivera", "top_candidate"],
      ["Ben Hale", "strong"],
    ]);
    const rated = (await auditEvents()).filter((e) => e.action === "application.rated");
    expect(rated.at(-1)).toMatchObject({ outcome: "allowed", recordType: "application", recordId: sam });
    expect(rated.at(-1)!.details).toEqual({ roleId: role.id, from: null, to: "top_candidate" });

    const events = (await auditEvents()).length;
    expect(await setRating(hm, sam, { rating: "top_candidate" })).toEqual({ ok: true, data: { changed: false, rating: "top_candidate" } });
    expect((await auditEvents()).length).toBe(events);
    expect((await getApplication(hm, sam))!.history.filter((h) => h.kind === "rating_changed")).toHaveLength(1);
  });

  it("clear rating: Maybe → none; history 'cleared rating (was Maybe)'", async () => {
    const { hm, sam } = await setup();
    await setRating(hm, sam, { rating: "maybe" });
    expect(await setRating(hm, sam, { rating: null })).toEqual({ ok: true, data: { changed: true, rating: null } });
    expect((await row(sam)).rating).toBeNull();
    expect((await getApplication(hm, sam))!.history[0]).toMatchObject({ kind: "rating_changed", from: "Maybe", to: null });
    expect(await setRating(hm, sam, { rating: "" })).toEqual({ ok: true, data: { changed: false, rating: null } });
    expect(await setRating(hm, sam, { rating: "great" })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});

describe("stage moves and outcomes", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-27, 28, E07-REQ-56..58: a forward move may go without a reason, a move back needs one; the new stage shows on profile, list and history", async () => {
    const { hm, role, sam, stages } = await setup();
    const interview = stages[1];
    // E07-REQ-56, 58: a move to a later stage needs no reason; the history reason is stored empty.
    expect(await moveStage(hm, sam, { stageId: interview.id, reason: "   " })).toEqual({ ok: true, data: { stageId: interview.id } });
    expect((await getApplication(hm, sam))!.history[0]).toMatchObject({ kind: "stage_changed", to: "Interview", reason: null });
    // E07-REQ-57: a move back still needs one.
    expect(await moveStage(hm, sam, { stageId: stages[0].id })).toMatchObject(REASON_REQUIRED);
    expect(await moveStage(hm, sam, { stageId: stages[0].id, reason: "  " })).toMatchObject(REASON_REQUIRED);
    expect((await row(sam)).stageId).toBe(interview.id);
    expect(await moveStage(hm, sam, { stageId: stages[0].id, reason: "Back for a second look" })).toEqual({ ok: true, data: { stageId: stages[0].id } });

    expect(await moveStage(hm, sam, { stageId: interview.id, reason: "  Strong interview " })).toEqual({ ok: true, data: { stageId: interview.id } });
    const profile = (await getApplication(hm, sam))!;
    expect(profile.stage).toMatchObject({ stageId: interview.id, name: "Interview" });
    expect((await getRole(hm, role.id))!.applications[0].stage.name).toBe("Interview");
    expect(profile.history[0]).toMatchObject({
      kind: "stage_changed",
      actorName: "Hana Manager",
      from: "Applied",
      to: "Interview",
      reason: "Strong interview",
    });
    const [moved] = (await auditEvents()).filter((e) => e.action === "application.stage_changed");
    expect(moved.details).toEqual({ roleId: role.id, fromStageId: stages[0].id, toStageId: interview.id });

    expect(await moveStage(hm, sam, { stageId: "x".repeat(3), reason: "r" })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await moveStage(hm, sam, { stageId: interview.id, reason: "x".repeat(1001) })).toMatchObject({
      ok: false,
      error: { fields: { reason: "Keep the reason under 1,000 characters." } },
    });
  });

  it("story 17.1: a move naming a stage the candidate has since left is refused, and changes nothing", async () => {
    const { hm, sam, stages } = await setup();
    expect(await moveStage(hm, sam, { stageId: stages[2].id, fromStageId: stages[0].id })).toMatchObject({ ok: true });
    expect(await moveStage(hm, sam, { stageId: stages[1].id, fromStageId: stages[0].id, reason: "r" })).toMatchObject({
      ok: false,
      error: { code: "already_moved", message: `Someone else moved this candidate to ${stages[2].name} first. Nothing was changed.` },
    });
    expect((await row(sam)).stageId).toBe(stages[2].id);
    expect((await auditEvents()).filter((e) => e.action === "application.stage_changed")).toHaveLength(1);
  });

  it("E02-UX-65, AD-5: the same stage or an unknown one is refused; a stage added later can be used by someone who applied before it", async () => {
    const { hm, role, sam, stages } = await setup();
    expect(await moveStage(hm, sam, { stageId: stages[0].id, reason: "r" })).toMatchObject({ ok: false, error: { code: "same_stage" } });
    expect(await moveStage(hm, sam, { stageId: uuidv7(), reason: "r" })).toMatchObject({ ok: false, error: { code: "stage_not_available" } });
    const [v1] = await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, role.id));
    const later = { id: uuidv7(), name: "Reference check" };
    await saveStages(hm, role.id, { ...v1.definition, stages: [...v1.definition.stages, later] });
    expect((await auditEvents()).filter((e) => e.action === "application.stage_changed")).toHaveLength(0);
    // Later in the role's stages, so no reason is needed.
    expect(await moveStage(hm, sam, { stageId: later.id })).toMatchObject({ ok: true });
    const profile = (await getApplication(hm, sam))!;
    expect(profile).toMatchObject({ setupVersion: 1, currentSetupVersion: 2, stage: { name: "Reference check", removed: false } });
    expect(profile.roleStages.map((s) => s.id)).toEqual([...stages, later].map((s) => s.id));
  });

  it("E02-REQ-29, 30, 54, AD-21: decline needs a reason; Declined sets decided_at; a move is then refused", async () => {
    const { hm, role, sam, stages } = await setup();
    expect(await declineApplication(hm, sam, { reason: "" })).toMatchObject(REASON_REQUIRED);
    expect((await row(sam)).outcome).toBeNull();

    const before = Date.now();
    const declined = await declineApplication(hm, sam, { reason: "Needs more youth ministry experience" });
    expect(declined).toMatchObject({ ok: true, data: { outcome: "declined" } });
    const after = await row(sam);
    expect(after).toMatchObject({ outcome: "declined", outcomeReason: "Needs more youth ministry experience" });
    expect(after.decidedAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const profile = (await getApplication(hm, sam))!;
    expect(profile).toMatchObject({ outcome: "declined", outcomeReason: "Needs more youth ministry experience", decidedAt: after.decidedAt });
    expect(profile.history[0]).toMatchObject({ kind: "declined", from: "Applied", to: "Declined", reason: "Needs more youth ministry experience" });
    const [event] = (await auditEvents()).filter((e) => e.action === "application.declined");
    expect(event.details).toEqual({ roleId: role.id, stageId: stages[0].id, outcome: "declined" });

    expect(await moveStage(hm, sam, { stageId: stages[1].id, reason: "Try" })).toMatchObject({ ok: false, error: { code: "application_ended" } });
    expect(await declineApplication(hm, sam, { reason: "Again" })).toMatchObject({ ok: false, error: { code: "application_ended" } });
    expect((await row(sam)).stageId).toBe(stages[0].id);
  });

  it("E02-REQ-31, 56: a withdrawal needs a reason; Withdrew keeps the candidate's reason", async () => {
    const { hm, sam } = await setup();
    expect(await recordWithdrawal(hm, sam, {})).toMatchObject(REASON_REQUIRED);
    expect(await recordWithdrawal(hm, sam, { reason: "Took a job in Denver" })).toMatchObject({ ok: true, data: { outcome: "withdrew" } });
    expect(await row(sam)).toMatchObject({ outcome: "withdrew", outcomeReason: "Took a job in Denver", decidedAt: expect.any(Date) });
    expect((await getApplication(hm, sam))!.history[0]).toMatchObject({ kind: "withdrew", reason: "Took a job in Denver" });
  });

  it("E02-REQ-48: a hire needs a reason; Hired refuses moves and reopening", async () => {
    const { hm, sam, stages } = await setup();
    expect(await recordHire(hm, sam, { reason: " ", startDate: HIRE_START })).toMatchObject(REASON_REQUIRED);
    expect(await recordHire(hm, sam, { reason: "Consistory vote", startDate: HIRE_START })).toMatchObject({ ok: true, data: { outcome: "hired" } });
    expect(await row(sam)).toMatchObject({ outcome: "hired", outcomeReason: "Consistory vote", decidedAt: expect.any(Date) });
    expect(await moveStage(hm, sam, { stageId: stages[1].id, reason: "r" })).toMatchObject({ ok: false, error: { code: "application_ended" } });
    expect(await reopenApplication(hm, sam, { reason: "Mistake" })).toMatchObject({
      ok: false,
      error: { code: "hired_final", message: "A hired application can't be reopened." },
    });
    expect((await row(sam)).outcome).toBe("hired");
  });

  it("E02-REQ-55, AD-21: reopening Declined and Withdrew clears outcome, reason and decided_at; both can move again", async () => {
    const { hm, role, sam, stages } = await setup();
    const ben = await addCandidateOk(hm, role.id, { name: "Ben Hale" });
    await declineApplication(hm, sam, { reason: "Declined by mistake" });
    await recordWithdrawal(hm, ben, { reason: "Changed his mind" });
    expect(await reopenApplication(hm, sam, { reason: "" })).toMatchObject(REASON_REQUIRED);
    expect(await reopenApplication(hm, sam, { reason: "Declined by mistake" })).toEqual({ ok: true, data: { reopened: true } });
    expect(await reopenApplication(hm, ben, { reason: "He's back" })).toEqual({ ok: true, data: { reopened: true } });
    for (const id of [sam, ben]) {
      expect(await row(id)).toMatchObject({ outcome: null, outcomeReason: null, decidedAt: null });
      expect(await moveStage(hm, id, { stageId: stages[1].id, reason: "Next" })).toMatchObject({ ok: true });
    }
    const history = (await getApplication(hm, sam))!.history;
    expect(history[1]).toMatchObject({ kind: "reopened", from: "Declined", reason: "Declined by mistake" });
    const reopened = (await auditEvents()).filter((e) => e.action === "application.reopened").map((e) => e.details);
    expect(reopened).toEqual([
      { roleId: role.id, fromOutcome: "declined" },
      { roleId: role.id, fromOutcome: "withdrew" },
    ]);
    expect(await reopenApplication(hm, sam, { reason: "Again" })).toMatchObject({ ok: false, error: { code: "not_ended" } });
  });

  it("reopen in a live role: refused on a Filled or Closed role (message names the status), allowed on Open and On Hold", async () => {
    const { hm, role, sam } = await setup();
    await declineApplication(hm, sam, { reason: "Not now" });
    await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0 });
    expect(await reopenApplication(hm, sam, { reason: "Mistake" })).toMatchObject({
      ok: false,
      error: { code: "role_not_live", message: "This role is Filled, so its applications can't be reopened." },
    });
    expect((await row(sam)).outcome).toBe("declined");

    const other = await openRole(hm, "Custodian");
    const ana = await addCandidateOk(hm, other.id, { name: "Ana Cruz" });
    await declineApplication(hm, ana, { reason: "Not now" });
    await changeRoleStatus(hm, other.id, { to: "closed", attachmentCount: 0 });
    expect(await reopenApplication(hm, ana, { reason: "Mistake" })).toMatchObject({
      ok: false,
      error: { message: "This role is Closed, so its applications can't be reopened." },
    });
    await changeRoleStatus(hm, other.id, { to: "open" });
    await changeRoleStatus(hm, other.id, { to: "on_hold" });
    expect(await reopenApplication(hm, ana, { reason: "Mistake" })).toMatchObject({ ok: true });
    await declineApplication(hm, ana, { reason: "Again" });
    await changeRoleStatus(hm, other.id, { to: "open" });
    expect(await reopenApplication(hm, ana, { reason: "Mistake" })).toMatchObject({ ok: true });
  });

  it("E02-REQ-32: the history lists each change with actor and time, newest first", async () => {
    const { hm, chad, sam, stages } = await setup();
    const noteResult = await writeNote(chad, sam, { body: "Warm" });
    if (!noteResult.ok) throw new Error("note failed");
    await editNote(chad, noteResult.data.noteId, { body: "Warm, clear" });
    await setRating(hm, sam, { rating: "strong" });
    await setRating(hm, sam, { rating: "top_candidate" });
    await moveStage(hm, sam, { stageId: stages[2].id, reason: "Strong theology" });
    await declineApplication(hm, sam, { reason: "Mistake coming" });
    await reopenApplication(hm, sam, { reason: "Declined by mistake" });
    await recordHire(hm, sam, { reason: "Consistory vote", startDate: HIRE_START });

    const history = (await getApplication(chad, sam))!.history;
    expect(history.map((h) => [h.kind, h.actorName, h.from, h.to, h.reason])).toEqual([
      ["start_date_set", "Hana Manager", null, HIRE_START, null],
      ["hired", "Hana Manager", "Committee review", "Hired", "Consistory vote"],
      ["reopened", "Hana Manager", "Declined", null, "Declined by mistake"],
      ["declined", "Hana Manager", "Committee review", "Declined", "Mistake coming"],
      ["stage_changed", "Hana Manager", "Applied", "Committee review", "Strong theology"],
      ["rating_changed", "Hana Manager", "Strong", "Top candidate", null],
      ["rating_changed", "Hana Manager", null, "Strong", null],
      ["note_edited", "Chad Interviewer", null, null, null],
      ["note_added", "Chad Interviewer", null, null, null],
      ["added", "Hana Manager", null, "Applied", null],
    ]);
    for (let i = 1; i < history.length; i++) expect(history[i - 1].occurredAt.getTime()).toBeGreaterThanOrEqual(history[i].occurredAt.getTime());
  });
});
