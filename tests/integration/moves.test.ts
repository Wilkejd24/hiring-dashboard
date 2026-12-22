import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/src/access/candidates";
import {
  declineApplication,
  moveStage,
  recordHire,
  recordWithdrawal,
  reopenApplication,
  setRating,
} from "@/src/access/moves";
import { editNote, writeNote } from "@/src/access/notes";
import { changeRoleStatus, getRole, saveStages } from "@/src/access/roles";
import { applicationOrigins, applicationOutcomes, applicationRatings, historyKinds, roleStatuses } from "@/src/hiring/model";
import { application, roleSetupVersion } from "@/src/hiring/schema";
import { permissions } from "@/src/identity/permissions";
import { getDb } from "@/src/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const stages = (await getRole(hm, role.id))!.role.currentVersion.definition.stages;
  return { hm, chad, admin, role, sam, stages };
}

async function row(applicationId: string) {
  const [found] = await getDb().select().from(application).where(eq(application.id, applicationId));
  return found;
}

const REASON_REQUIRED = { ok: false, error: { code: "invalid_input", fields: { reason: "Enter a reason." } } };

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
    const { hm, role, sam, stages } = await setup();
    expect(await moveStage(hm, sam, { stageId: stages[2].id, fromStageId: stages[0].id })).toMatchObject({ ok: true });
    expect(await moveStage(hm, sam, { stageId: stages[1].id, fromStageId: stages[0].id, reason: "r" })).toMatchObject({
      ok: false,
      error: { code: "already_moved", message: `Someone else moved this candidate to ${stages[2].name} first. Nothing was changed.` },
    });
    expect((await row(sam)).stageId).toBe(stages[2].id);
    expect((await auditEvents()).filter((e) => e.action === "application.stage_changed")).toHaveLength(1);
    const page = (await getRole(hm, role.id))!;
    expect(page.versionStages[1].map((st) => st.id)).toEqual(stages.map((st) => st.id));
  });

  it("E02-UX-65: the same stage, or a stage outside the application's own version, is refused", async () => {
    const { hm, role, sam, stages } = await setup();
    expect(await moveStage(hm, sam, { stageId: stages[0].id, reason: "r" })).toMatchObject({ ok: false, error: { code: "same_stage" } });
    expect(await moveStage(hm, sam, { stageId: uuidv7(), reason: "r" })).toMatchObject({ ok: false, error: { code: "stage_not_available" } });
    const [v1] = await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, role.id));
    const later = { id: uuidv7(), name: "Reference check" };
    await saveStages(hm, role.id, { ...v1.definition, stages: [...v1.definition.stages, later] });
    expect(await moveStage(hm, sam, { stageId: later.id, reason: "r" })).toMatchObject({ ok: false, error: { code: "stage_not_available" } });
    const profile = (await getApplication(hm, sam))!;
    expect(profile).toMatchObject({ setupVersion: 1, currentSetupVersion: 2 });
    expect(profile.ownStages.map((s) => s.id)).toEqual(stages.map((s) => s.id));
    expect((await auditEvents()).filter((e) => e.action === "application.stage_changed")).toHaveLength(0);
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

describe("permissions and audit", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-43, INV-9: an interviewer's rate, move, decline, withdrawal, hire and reopen are each refused and recorded", async () => {
    const { hm, chad, role, sam, stages } = await setup();
    const ben = await addCandidateOk(hm, role.id, { name: "Ben Hale" });
    await declineApplication(hm, ben, { reason: "Not now" });
    const before = (await auditEvents()).length;
    const attempts = [
      ["application.rated", "rating.set", await setRating(chad, sam, { rating: "top_candidate" })],
      ["application.stage_changed", "application.move", await moveStage(chad, sam, { stageId: stages[1].id, reason: "r" })],
      ["application.declined", "application.move", await declineApplication(chad, sam, { reason: "r" })],
      ["application.withdrew", "application.move", await recordWithdrawal(chad, sam, { reason: "r" })],
      ["application.hired", "application.move", await recordHire(chad, sam, { reason: "r", startDate: HIRE_START })],
      ["application.reopened", "application.move", await reopenApplication(chad, ben, { reason: "r" })],
      // Bad input is refused for permission first, and recorded.
      ["application.stage_changed", "application.move", await moveStage(chad, sam, {})],
    ] as const;
    for (const [, , result] of attempts) {
      expect(result).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });
    }
    const refusals = (await auditEvents()).slice(before);
    expect(refusals.map((e) => [e.action, e.outcome, e.actorUserId, (e.details as { permission: string }).permission])).toEqual(
      attempts.map(([action, permission]) => [action, "refused", chad.userId, permission]),
    );
    expect(await row(sam)).toMatchObject({ rating: null, outcome: null, stageId: stages[0].id });
    expect((await row(ben)).outcome).toBe("declined");
  });

  it("E02-REQ-50, 42: an admin does each hiring manager action; each writes its audit event", async () => {
    const { admin, role, sam, stages } = await setup();
    const ben = await addCandidateOk(admin, role.id, { name: "Ben Hale" });
    const cy = await addCandidateOk(admin, role.id, { name: "Cy Moss" });
    expect(await setRating(admin, sam, { rating: "maybe" })).toMatchObject({ ok: true });
    expect(await moveStage(admin, sam, { stageId: stages[1].id, reason: "Good call" })).toMatchObject({ ok: true });
    expect(await declineApplication(admin, ben, { reason: "Not a fit" })).toMatchObject({ ok: true });
    expect(await reopenApplication(admin, ben, { reason: "Mistake" })).toMatchObject({ ok: true });
    expect(await recordWithdrawal(admin, cy, { reason: "Moved away" })).toMatchObject({ ok: true });
    expect(await recordHire(admin, sam, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
    const actions = (await auditEvents()).filter((e) => e.actorUserId === admin.userId && e.recordId !== role.id && e.action.startsWith("application."));
    expect(actions.map((e) => `${e.action}:${e.outcome}`)).toEqual([
      "application.created:allowed",
      "application.created:allowed",
      "application.rated:allowed",
      "application.stage_changed:allowed",
      "application.declined:allowed",
      "application.reopened:allowed",
      "application.withdrew:allowed",
      "application.hired:allowed",
    ]);
  });

  it("unknown or malformed application ids: not_found with no allowed event", async () => {
    const { hm } = await setup();
    const before = (await auditEvents()).filter((e) => e.outcome === "allowed").length;
    expect(await setRating(hm, uuidv7(), { rating: "maybe" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await declineApplication(hm, "nope", { reason: "r" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await reopenApplication(hm, uuidv7(), { reason: "r" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).filter((e) => e.outcome === "allowed").length).toBe(before);
  });

  it("AD-15: no note text, reason or name in any audit detail across notes, ratings, moves, outcomes and close-out", async () => {
    const { hm, chad, role, sam, stages } = await setup();
    const ben = await addCandidateOk(hm, role.id, { name: "Ben Secretname" });
    const noteResult = await writeNote(chad, sam, { body: "Secret note text" });
    if (!noteResult.ok) throw new Error("note failed");
    await editNote(chad, noteResult.data.noteId, { body: "Secret edited text" });
    await editNote(hm, noteResult.data.noteId, { body: "Secret refused text" });
    await setRating(hm, sam, { rating: "top_candidate" });
    await setRating(chad, sam, { rating: "maybe" });
    await moveStage(hm, sam, { stageId: stages[1].id, reason: "Secret move reason" });
    await declineApplication(hm, ben, { reason: "Secret decline reason" });
    await reopenApplication(hm, ben, { reason: "Secret reopen reason" });
    await recordHire(hm, sam, { reason: "Secret hire reason", startDate: HIRE_START });
    await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 1, declineReason: "Secret close-out reason" });
    await getApplication(chad, sam);

    const enums = new Set<string>([
      ...roleStatuses,
      ...applicationOrigins,
      ...applicationOutcomes,
      ...applicationRatings,
      ...historyKinds,
      ...permissions,
      "not_author",
    ]);
    const events = await auditEvents();
    for (const e of events) {
      expect(nonIdDetails(e.details, enums), `${e.action} ${JSON.stringify(e.details)}`).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Secret|Sam|Rivera|Hana/);
    }
    for (const action of [
      "note.created",
      "note.updated",
      "application.rated",
      "application.stage_changed",
      "application.declined",
      "application.reopened",
      "application.hired",
      "role.status_changed",
    ]) {
      expect(events.some((e) => e.action === action && e.outcome === "allowed"), action).toBe(true);
    }
  });
});

describe("story 9.3: an optional note on a move or a rating (E09-REQ-07..10, 26)", () => {
  beforeEach(resetDatabase);

  it("E09-REQ-08: a rating change carries a note on its history entry, shown with the entry; no note stores none", async () => {
    const { hm, sam } = await setup();
    expect(await setRating(hm, sam, { rating: "top_candidate", note: "  Strong phone call  " })).toMatchObject({ ok: true, data: { changed: true } });
    let history = (await getApplication(hm, sam))!.history.filter((h) => h.kind === "rating_changed");
    expect(history[0]).toMatchObject({ to: "Top candidate", reason: "Strong phone call" });
    expect(await setRating(hm, sam, { rating: "maybe", note: "" })).toMatchObject({ ok: true });
    expect(await setRating(hm, sam, { rating: null, note: "   " })).toMatchObject({ ok: true });
    history = (await getApplication(hm, sam))!.history.filter((h) => h.kind === "rating_changed");
    expect(history.map((h) => h.reason)).toEqual([null, null, "Strong phone call"]);
  });

  it("E09-REQ-08: the same rating with a note records nothing; the audit event never holds the note (INV-9)", async () => {
    const { hm, sam } = await setup();
    await setRating(hm, sam, { rating: "top_candidate", note: "Private remark about the candidate" });
    expect(await setRating(hm, sam, { rating: "top_candidate", note: "Another remark" })).toMatchObject({ ok: true, data: { changed: false } });
    expect((await getApplication(hm, sam))!.history.filter((h) => h.kind === "rating_changed")).toHaveLength(1);
    const rated = (await auditEvents()).filter((e) => e.action === "application.rated");
    expect(rated).toHaveLength(1);
    expect(JSON.stringify(rated[0].details)).not.toContain("remark");
  });

  it("E09-REQ-07, 08: 300 characters are fine, 301 are refused with nothing saved", async () => {
    const { hm, sam, stages } = await setup();
    expect(await setRating(hm, sam, { rating: "top_candidate", note: "n".repeat(300) })).toMatchObject({ ok: true });
    expect(await setRating(hm, sam, { rating: "maybe", note: "n".repeat(301) })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { note: "Keep the note to 300 characters or fewer." } } });
    expect((await getApplication(hm, sam))!.rating).toBe("top_candidate");
    expect(await moveStage(hm, sam, { stageId: stages[1].id, reason: "r".repeat(301) })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { reason: "Keep the note to 300 characters or fewer." } },
    });
    expect((await getApplication(hm, sam))!.stage.stageId).toBe(stages[0].id);
    expect(await moveStage(hm, sam, { stageId: stages[1].id, reason: "r".repeat(300) })).toMatchObject({ ok: true });
  });

  it("E09-REQ-07, 09, 10: a forward move needs no note and keeps one on its entry; a move back still needs its (longer) reason", async () => {
    const { hm, sam, stages } = await setup();
    expect(await moveStage(hm, sam, { stageId: stages[1].id })).toMatchObject({ ok: true });
    expect(await moveStage(hm, sam, { stageId: stages[2].id, reason: "strong phone call" })).toMatchObject({ ok: true });
    const moves = (await getApplication(hm, sam))!.history.filter((h) => h.kind === "stage_changed");
    expect(moves.map((h) => h.reason)).toEqual(["strong phone call", null]);
    expect(await moveStage(hm, sam, { stageId: stages[0].id })).toMatchObject({ ok: false, error: { fields: { reason: "Enter a reason." } } });
    expect(await moveStage(hm, sam, { stageId: stages[0].id, reason: "b".repeat(1000) })).toMatchObject({ ok: true });
  });
});
