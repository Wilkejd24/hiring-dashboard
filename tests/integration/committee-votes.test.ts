// Committee and consistory votes.

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { recordVote } from "@/data/access/committee";
import { declineApplication, recordHire, recordWithdrawal } from "@/data/access/moves";
import { getRole } from "@/data/access/roles";
import { user } from "@/data/core/schema";
import { application, applicationVote } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { NOW, TODAY, TOMORROW, later, setup, vote, voteRows, historyOf, events } from "./committee-setup";

describe("committee and consistory votes", () => {
  beforeEach(resetDatabase);

  it("E03-REQ-42, 48: a committee vote Recommended today is the current vote on the profile and the candidate list", async () => {
    const { hm, chad, role, sam } = await setup();
    const result = await recordVote(hm, sam, vote("committee", "recommended", { note: "  Unanimous.  " }), NOW);
    expect(result).toMatchObject({ ok: true, data: { body: "committee", outcome: "recommended", decidedOn: TODAY, corrected: false } });
    const voteId = (result as { data: { voteId: string } }).data.voteId;

    const [row] = await voteRows();
    expect(row).toMatchObject({ id: voteId, applicationId: sam, body: "committee", outcome: "recommended", decidedOn: TODAY, note: "Unanimous.", correctionReason: null, recordedBy: hm.userId });

    const [entry] = await historyOf(sam, "vote_recorded");
    expect(entry).toMatchObject({ actorUserId: hm.userId, fromValue: null, toValue: "recommended", reason: null, subjectId: voteId });

    const [event] = await events("vote.recorded");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "application", recordId: sam });
    expect(event.details).toEqual({ voteId, applicationId: sam, roleId: role.id, body: "committee", outcome: "recommended", decidedOn: TODAY });

    // Interviewers read votes (E03-REQ-53).
    const profile = (await getApplication(chad, sam))!;
    expect(profile.votes.committee).toMatchObject({ id: voteId, outcome: "recommended", decidedOn: TODAY, note: "Unanimous.", recordedByName: "Hana Manager" });
    expect(profile.votes.consistory).toBeNull();
    expect(profile.history[0]).toMatchObject({ kind: "vote_recorded", voteBody: "committee", to: "Recommended", from: null });

    const page = (await getRole(chad, role.id))!;
    expect(page.votes[sam]).toEqual({ committee: { outcome: "recommended", decidedOn: TODAY }, consistory: null });

    // A vote never moves the application (parent Never).
    const [app] = await getDb().select().from(application).where(eq(application.id, sam));
    expect(app.outcome).toBeNull();
    expect(app.stageId).toBe(page.applications[0].stage.stageId);
    expect(await historyOf(sam, "stage_changed")).toHaveLength(0);
  });

  it("E03-REQ-43, 44: a consistory vote before any committee vote is refused; after Recommended it is saved and shown", async () => {
    const { hm, role, sam } = await setup();
    expect(await recordVote(hm, sam, vote("consistory", "approved"), NOW)).toEqual({
      ok: false,
      error: { code: "committee_vote_needed", message: "Record a Recommended committee vote before the consistory vote." },
    });
    expect(await voteRows()).toHaveLength(0);
    expect(await events("vote.recorded")).toHaveLength(0);

    // A Declined committee vote does not allow it either.
    await recordVote(hm, sam, vote("committee", "declined"), NOW);
    expect(await recordVote(hm, sam, vote("consistory", "approved"), later(1))).toMatchObject({ ok: false, error: { code: "committee_vote_needed" } });

    await recordVote(hm, sam, vote("committee", "recommended", { correctionReason: "Recorded the wrong outcome." }), later(2));
    expect(await recordVote(hm, sam, vote("consistory", "approved"), later(3))).toMatchObject({ ok: true, data: { body: "consistory", outcome: "approved", corrected: false } });

    const profile = (await getApplication(hm, sam))!;
    expect(profile.votes.consistory).toMatchObject({ outcome: "approved", decidedOn: TODAY });
    expect(profile.votes.committee).toMatchObject({ outcome: "recommended" });
    expect((await getRole(hm, role.id))!.votes[sam]).toEqual({
      committee: { outcome: "recommended", decidedOn: TODAY },
      consistory: { outcome: "approved", decidedOn: TODAY },
    });
  });

  it("the outcome must belong to the body: committee ⇒ Recommended or Declined, consistory ⇒ Approved or Declined", async () => {
    const { hm, sam } = await setup();
    expect(await recordVote(hm, sam, vote("committee", "approved"), NOW)).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { outcome: "Choose the outcome." } } });
    await recordVote(hm, sam, vote("committee", "recommended"), NOW);
    expect(await recordVote(hm, sam, vote("consistory", "recommended"), NOW)).toMatchObject({ ok: false, error: { fields: { outcome: "Choose the outcome." } } });
    expect(await recordVote(hm, sam, vote("elders", "approved"), NOW)).toMatchObject({ ok: false, error: { fields: { body: expect.any(String) } } });
    // The database refuses it too.
    await expect(
      getDb().insert(applicationVote).values({ id: uuidv7(), applicationId: sam, body: "committee", outcome: "approved", decidedOn: TODAY, recordedBy: (await getDb().select().from(user))[0].id }),
    ).rejects.toThrow();
    expect(await voteRows()).toHaveLength(1);
  });

  it("E03-REQ-45: a second committee vote with a reason is a correction: newest is current, both rows kept, vote_corrected from the old outcome", async () => {
    const { hm, admin, role, sam } = await setup();
    await recordVote(hm, sam, vote("committee", "declined", { decidedOn: "2026-12-16" }), NOW);

    // Missing reason: refused, nothing written.
    expect(await recordVote(admin, sam, vote("committee", "recommended"), later(1))).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "Give a reason for the correction.", fields: { correctionReason: "Give a reason for the correction." } },
    });
    expect(await recordVote(admin, sam, vote("committee", "recommended", { correctionReason: "r".repeat(501) }), later(1))).toMatchObject({
      ok: false,
      error: { fields: { correctionReason: "Keep the reason to 500 characters or fewer." } },
    });
    expect(await voteRows()).toHaveLength(1);

    const corrected = await recordVote(admin, sam, vote("committee", "recommended", { correctionReason: "Minutes show it passed." }), later(2));
    expect(corrected).toMatchObject({ ok: true, data: { outcome: "recommended", decidedOn: TODAY, corrected: true } });
    const voteId = (corrected as { data: { voteId: string } }).data.voteId;

    const rows = await voteRows();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === voteId)).toMatchObject({ correctionReason: "Minutes show it passed.", recordedBy: admin.userId });

    const [entry] = await historyOf(sam, "vote_corrected");
    expect(entry).toMatchObject({ actorUserId: admin.userId, fromValue: "declined", toValue: "recommended", reason: null, subjectId: voteId });
    const [event] = await events("vote.corrected");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordType: "application", recordId: sam });
    expect(event.details).toEqual({ voteId, applicationId: sam, roleId: role.id, body: "committee", outcome: "recommended", decidedOn: TODAY });

    const profile = (await getApplication(hm, sam))!;
    expect(profile.votes.committee).toMatchObject({ id: voteId, outcome: "recommended", correctionReason: "Minutes show it passed." });
    expect(profile.votes.entries.map((v) => v.outcome)).toEqual(["recommended", "declined"]);
    expect(profile.history.filter((h) => h.kind.startsWith("vote_")).map((h) => [h.kind, h.voteBody, h.from, h.to])).toEqual([
      ["vote_corrected", "committee", "Declined", "Recommended"],
      ["vote_recorded", "committee", null, "Declined"],
    ]);
  });

  it("current vote: a tie on recorded_at goes to the larger id", async () => {
    const { hm, role, sam } = await setup();
    await recordVote(hm, sam, vote("committee", "declined"), NOW);
    // Same recorded_at (NOW) for the correction: the newer id wins.
    await recordVote(hm, sam, vote("committee", "recommended", { correctionReason: "Typo." }), NOW);
    expect((await getApplication(hm, sam))!.votes.committee).toMatchObject({ outcome: "recommended" });
    expect((await getRole(hm, role.id))!.votes[sam].committee).toMatchObject({ outcome: "recommended" });
  });

  it("a correction of the consistory vote also needs a reason; a first vote's reason is not stored", async () => {
    const { hm, sam } = await setup();
    await recordVote(hm, sam, vote("committee", "recommended", { correctionReason: "ignored on a first vote" }), NOW);
    expect((await voteRows())[0].correctionReason).toBeNull();
    await recordVote(hm, sam, vote("consistory", "approved"), later(1));
    expect(await recordVote(hm, sam, vote("consistory", "declined"), later(2))).toMatchObject({ ok: false, error: { fields: { correctionReason: expect.any(String) } } });
    expect(await recordVote(hm, sam, vote("consistory", "declined", { correctionReason: "Recount." }), later(3))).toMatchObject({ ok: true, data: { corrected: true } });
    expect((await getApplication(hm, sam))!.votes.consistory).toMatchObject({ outcome: "declined" });
  });

  it("committee correction to Declined while a consistory vote exists is refused: correct the consistory vote first", async () => {
    const { hm, sam } = await setup();
    await recordVote(hm, sam, vote("committee", "recommended"), NOW);
    await recordVote(hm, sam, vote("consistory", "approved"), later(1));
    expect(await recordVote(hm, sam, vote("committee", "declined", { correctionReason: "Wrong." }), later(2))).toEqual({
      ok: false,
      error: { code: "consistory_vote_exists", message: "Correct the consistory vote first." },
    });
    expect(await voteRows()).toHaveLength(2);
    // A committee correction that stays Recommended (a new date) is fine.
    expect(await recordVote(hm, sam, vote("committee", "recommended", { decidedOn: "2026-12-15", correctionReason: "Date was wrong." }), later(3))).toMatchObject({ ok: true });
  });

  it("E03-REQ-46: a vote dated tomorrow in Chicago is refused, even when it is already tomorrow in UTC", async () => {
    const { hm, sam } = await setup();
    expect(await recordVote(hm, sam, vote("committee", "recommended", { decidedOn: TOMORROW }), NOW)).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "Choose today or an earlier date.", fields: { decidedOn: "Choose today or an earlier date." } },
    });
    const lateEvening = new Date("2026-12-19T03:00:00Z");
    expect(await recordVote(hm, sam, vote("committee", "recommended", { decidedOn: TOMORROW }), lateEvening)).toMatchObject({ ok: false, error: { fields: { decidedOn: expect.any(String) } } });
    expect(await voteRows()).toHaveLength(0);
    expect(await recordVote(hm, sam, vote("committee", "recommended", { decidedOn: TODAY }), lateEvening)).toMatchObject({ ok: true });
  });

  it("E03-REQ-49: no vote on a Declined or Withdrew application; a Hired one takes votes, marked entered after the hire", async () => {
    const { hm, role, sam } = await setup();
    const pat = await addCandidateOk(hm, role.id, { name: "Pat Lee", email: "pat@example.org" });
    const kim = await addCandidateOk(hm, role.id, { name: "Kim Park", email: "kim@example.org" });
    await declineApplication(hm, sam, { reason: "Not a fit." });
    await recordWithdrawal(hm, pat, { reason: "Took another job." });
    for (const id of [sam, pat]) {
      expect(await recordVote(hm, id, vote("committee", "recommended"), NOW)).toEqual({
        ok: false,
        error: { code: "application_ended", message: "This application has ended, so no vote can be recorded on it." },
      });
    }
    expect(await voteRows()).toHaveLength(0);

    await recordVote(hm, kim, vote("committee", "recommended"), NOW);
    await recordHire(hm, kim, { reason: "Consistory approved.", startDate: HIRE_START });
    // Hiring manager, 2026-12-15: the consistory vote can be entered after the hire, and is marked so.
    expect(await recordVote(hm, kim, vote("consistory", "approved"), later(1))).toMatchObject({ ok: true, data: { corrected: false } });
    expect(await recordVote(hm, kim, vote("committee", "recommended", { decidedOn: "2026-12-17", correctionReason: "Date." }), later(2))).toMatchObject({ ok: true });
    const profile = (await getApplication(hm, kim))!;
    expect(profile.outcome).toBe("hired");
    expect(profile.votes.consistory).toMatchObject({ outcome: "approved", enteredAfterHire: true });
    expect(profile.votes.committee).toMatchObject({ outcome: "recommended", enteredAfterHire: true });
    expect(profile.votes.entries.filter((v) => !v.enteredAfterHire)).toEqual([expect.objectContaining({ body: "committee", correctionReason: null })]);
    const voteHistory = profile.history.filter((h) => h.kind === "vote_recorded" || h.kind === "vote_corrected");
    expect(voteHistory.map((h) => [h.kind, h.voteBody, h.voteAfterHire]).sort()).toEqual(
      [
        ["vote_corrected", "committee", true],
        ["vote_recorded", "committee", false],
        ["vote_recorded", "consistory", true],
      ].sort(),
    );
    // A vote never moves the application: still Hired.
    expect((await getApplication(hm, kim))!.outcome).toBe("hired");
  });

  it("E03-REQ-50: a 2,001-character note is refused; 2,000 is allowed", async () => {
    const { hm, sam } = await setup();
    expect(await recordVote(hm, sam, vote("committee", "recommended", { note: "n".repeat(2_001) }), NOW)).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { note: "Keep the note to 2,000 characters or fewer." } },
    });
    expect(await voteRows()).toHaveLength(0);
    expect(await recordVote(hm, sam, vote("committee", "recommended", { note: "n".repeat(2_000) }), NOW)).toMatchObject({ ok: true });
  });

  it("unknown or bad application id: not found, no event", async () => {
    const { hm } = await setup();
    const before = (await auditEvents()).length;
    expect(await recordVote(hm, uuidv7(), vote("committee", "recommended"), NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await recordVote(hm, "bad", vote("committee", "recommended"), NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).length).toBe(before);
  });

  it("concurrent first committee votes: one is recorded, the other becomes a correction needing a reason", async () => {
    const { hm, admin, sam } = await setup();
    const results = await Promise.all([
      recordVote(hm, sam, vote("committee", "recommended"), NOW),
      recordVote(admin, sam, vote("committee", "declined"), NOW),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error.fields?.correctionReason)).toHaveLength(1);
    expect(await voteRows()).toHaveLength(1);
  });
});
