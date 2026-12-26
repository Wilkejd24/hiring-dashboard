// Who may move, what is logged, and the optional note.

import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { declineApplication, moveStage, recordHire, recordWithdrawal, reopenApplication, setRating } from "@/data/access/moves";
import { editNote, writeNote } from "@/data/access/notes";
import { changeRoleStatus } from "@/data/access/roles";
import { applicationOrigins, applicationOutcomes, applicationRatings, historyKinds, roleStatuses } from "@/data/hiring/model";
import { permissions } from "@/data/identity/permissions";
import { addCandidateOk, auditEvents, nonIdDetails, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { setup, row } from "./moves-setup";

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
