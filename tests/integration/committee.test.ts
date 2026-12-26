import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { editFeedback, recordFeedback, recordVote } from "@/data/access/committee";
import { declineApplication, recordHire, recordWithdrawal } from "@/data/access/moves";
import { getRole } from "@/data/access/roles";
import { draftWriteup, saveWriteup } from "@/data/access/writeups";
import { user } from "@/data/core/schema";
import { application, applicationHistory, applicationVote, committeeFeedback } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 3.4 (E03-REQ-37..53, INV-9): committee feedback and both votes, every row of the plan's matrix. */

// Dec 18, 2026, 11:00 in Chicago.
const NOW = new Date("2026-12-18T17:00:00Z");
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const FEEDBACK = { receivedOn: TODAY, source: "Personnel committee chair", body: "The committee liked Sam's plan for volunteers.\nThey want references." };

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, admin, role, sam };
}

const vote = (body: string, outcome: string, more: Record<string, unknown> = {}) => ({ body, outcome, decidedOn: TODAY, note: "", correctionReason: "", ...more });
const feedbackRows = () => getDb().select().from(committeeFeedback);
const voteRows = () => getDb().select().from(applicationVote);
const historyOf = (applicationId: string, kind: string) =>
  getDb()
    .select()
    .from(applicationHistory)
    .where(sql`${applicationHistory.applicationId} = ${applicationId} and ${applicationHistory.kind} = ${kind}`);
const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

describe("committee feedback", () => {
  beforeEach(resetDatabase);

  it("E03-REQ-37, 38: the hiring manager records feedback; history and event; the profile lists it; an interviewer reads it", async () => {
    const { hm, chad, role, sam } = await setup();
    const result = await recordFeedback(hm, sam, { ...FEEDBACK, source: `  ${FEEDBACK.source}  ` }, NOW);
    expect(result).toMatchObject({ ok: true, data: { feedbackId: expect.any(String) } });
    const feedbackId = (result as { data: { feedbackId: string } }).data.feedbackId;

    const [row] = await feedbackRows();
    expect(row).toMatchObject({ id: feedbackId, applicationId: sam, ...FEEDBACK, recordedBy: hm.userId, updatedBy: hm.userId });

    const [entry] = await historyOf(sam, "committee_feedback_added");
    expect(entry).toMatchObject({ actorUserId: hm.userId, fromValue: null, toValue: null, reason: null, subjectId: feedbackId });

    const [event] = await events("committee_feedback.recorded");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "application", recordId: sam });
    expect(event.details).toEqual({ feedbackId, applicationId: sam, roleId: role.id, receivedOn: TODAY });

    const profile = (await getApplication(chad, sam))!;
    expect(profile.committeeFeedback).toEqual([
      expect.objectContaining({ id: feedbackId, ...FEEDBACK, recordedByName: "Hana Manager", edited: false }),
    ]);
    expect(profile.history[0]).toMatchObject({ kind: "committee_feedback_added", actorName: "Hana Manager", from: null });
    const [viewed] = (await events("application.viewed")).slice(-1);
    expect(viewed).toMatchObject({ outcome: "allowed", actorUserId: chad.userId });
    expect(viewed.details).toMatchObject({ feedbackCount: 1, voteCount: 0 });
  });

  it("E03-REQ-39, 40: empty text, 5,001 characters, a 121-character source and tomorrow are field errors; nothing written", async () => {
    const { hm, sam } = await setup();
    const cases: [Record<string, unknown>, string, string][] = [
      [{ ...FEEDBACK, body: "   " }, "body", "Write what the committee said."],
      [{ ...FEEDBACK, body: "x".repeat(5_001) }, "body", "Keep the feedback to 5,000 characters or fewer."],
      [{ ...FEEDBACK, source: "s".repeat(121) }, "source", "Keep “From” to 120 characters or fewer."],
      [{ ...FEEDBACK, source: "" }, "source", "Say who the feedback came from."],
      [{ ...FEEDBACK, receivedOn: TOMORROW }, "receivedOn", "Choose today or an earlier date."],
      [{ ...FEEDBACK, receivedOn: "12/18/2026" }, "receivedOn", "Choose the date the feedback was received."],
    ];
    for (const [input, field, message] of cases) {
      expect(await recordFeedback(hm, sam, input, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { [field]: message } } });
    }
    expect(await feedbackRows()).toHaveLength(0);
    expect(await historyOf(sam, "committee_feedback_added")).toHaveLength(0);
    expect(await events("committee_feedback.recorded")).toHaveLength(0);
    // The limits themselves are allowed.
    expect(await recordFeedback(hm, sam, { ...FEEDBACK, body: "x".repeat(5_000), source: "s".repeat(120) }, NOW)).toMatchObject({ ok: true });
  });

  it("E03-REQ-40: today is decided in Chicago: at 21:00 on Dec 18 there, Dec 19 is still tomorrow", async () => {
    const { hm, sam } = await setup();
    const lateEvening = new Date("2026-12-19T03:00:00Z");
    expect(await recordFeedback(hm, sam, { ...FEEDBACK, receivedOn: TOMORROW }, lateEvening)).toMatchObject({
      ok: false,
      error: { fields: { receivedOn: "Choose today or an earlier date." } },
    });
    expect(await recordFeedback(hm, sam, { ...FEEDBACK, receivedOn: TODAY }, lateEvening)).toMatchObject({ ok: true });
  });

  it("E03-REQ-41: an edit saves the new text and adds committee_feedback_added from 'edited'; the same values record nothing", async () => {
    const { hm, admin, role, sam } = await setup();
    const created = await recordFeedback(hm, sam, FEEDBACK, NOW);
    const feedbackId = (created as { data: { feedbackId: string } }).data.feedbackId;

    const edited = { receivedOn: "2026-12-17", source: "Committee secretary", body: "Corrected: they want two references." };
    expect(await editFeedback(admin, feedbackId, edited, later(5))).toEqual({ ok: true, data: { changed: true } });
    const [row] = await feedbackRows();
    expect(row).toMatchObject({ ...edited, recordedBy: hm.userId, updatedBy: admin.userId });

    const entries = await historyOf(sam, "committee_feedback_added");
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.fromValue === "edited")).toMatchObject({ actorUserId: admin.userId, toValue: null, reason: null, subjectId: feedbackId });

    const [event] = await events("committee_feedback.updated");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordType: "committee_feedback", recordId: feedbackId });
    expect(event.details).toEqual({ applicationId: sam, roleId: role.id, receivedOn: "2026-12-17" });

    const profile = (await getApplication(hm, sam))!;
    expect(profile.committeeFeedback[0]).toMatchObject({ ...edited, edited: true, recordedByName: "Hana Manager", updatedByName: "Ada Admin" });
    expect(profile.history[0]).toMatchObject({ kind: "committee_feedback_added", actorName: "Ada Admin", from: "edited" });

    const historyBefore = (await historyOf(sam, "committee_feedback_added")).length;
    const eventsBefore = (await auditEvents()).length;
    expect(await editFeedback(hm, feedbackId, { ...edited, body: `${edited.body}  ` }, later(6))).toEqual({ ok: true, data: { changed: false } });
    expect((await historyOf(sam, "committee_feedback_added")).length).toBe(historyBefore);
    expect((await auditEvents()).length).toBe(eventsBefore);

    // An edit is checked like a new entry.
    expect(await editFeedback(hm, feedbackId, { ...edited, receivedOn: TOMORROW }, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await editFeedback(hm, uuidv7(), edited, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await editFeedback(hm, "nope", edited, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("feedback on an unknown application is not found, with no event", async () => {
    const { hm } = await setup();
    const before = (await auditEvents()).length;
    expect(await recordFeedback(hm, uuidv7(), FEEDBACK, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await recordFeedback(hm, "bad", FEEDBACK, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).length).toBe(before);
  });
});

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

describe("committee permissions and the record (E03-REQ-51..53, INV-9)", () => {
  beforeEach(resetDatabase);

  it("E03-REQ-53: an interviewer's feedback, edit and vote are refused and recorded; nothing written", async () => {
    const { hm, chad, sam } = await setup();
    const created = await recordFeedback(hm, sam, FEEDBACK, NOW);
    const feedbackId = (created as { data: { feedbackId: string } }).data.feedbackId;
    const gone = await addUser({ email: "gone@example.org", name: "Gone User", appRole: "hiring_manager" });
    await getDb().update(user).set({ active: false }).where(eq(user.id, gone.id));

    for (const actor of [chad, null, actorFor(gone)]) {
      expect(await recordFeedback(actor, sam, FEEDBACK, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await editFeedback(actor, feedbackId, { ...FEEDBACK, body: "Changed" }, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await recordVote(actor, sam, vote("committee", "recommended"), NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    // Refused before validation: invalid input from an interviewer is recorded too.
    expect(await recordVote(chad, sam, {}, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });

    const refusedFeedback = (await events("committee_feedback.recorded")).filter((e) => e.outcome === "refused");
    expect(refusedFeedback.map((e) => e.actorUserId)).toEqual([chad.userId, null, gone.id]);
    for (const e of refusedFeedback) expect(e.details).toMatchObject({ permission: "committee_feedback.manage" });
    const refusedEdits = (await events("committee_feedback.updated")).filter((e) => e.outcome === "refused");
    expect(refusedEdits).toHaveLength(3);
    for (const e of refusedEdits) expect(e).toMatchObject({ recordType: "committee_feedback", recordId: feedbackId });
    const refusedVotes = (await events("vote.recorded")).filter((e) => e.outcome === "refused");
    expect(refusedVotes.map((e) => e.actorUserId)).toEqual([chad.userId, null, gone.id, chad.userId]);
    for (const e of refusedVotes) expect(e.details).toMatchObject({ permission: "vote.record" });
    // Every refusal names the application, including the deactivated user's (refused inside the transaction).
    for (const e of refusedVotes) expect(e).toMatchObject({ recordType: "application", recordId: sam });
    for (const e of refusedFeedback) expect(e).toMatchObject({ recordType: "application", recordId: sam });
    expect(await feedbackRows()).toHaveLength(1);
    expect((await feedbackRows())[0].body).toBe(FEEDBACK.body);
    expect(await voteRows()).toHaveLength(0);
  });

  it("a malformed id is not found before the permission check: no event records it", async () => {
    const { chad, hm } = await setup();
    const bad = "not-a-uuid-" + "x".repeat(200);
    const before = (await auditEvents()).length;
    for (const actor of [chad, hm]) {
      expect(await recordFeedback(actor, bad, FEEDBACK, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await editFeedback(actor, bad, FEEDBACK, NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await recordVote(actor, bad, vote("committee", "recommended"), NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await saveWriteup(actor, bad, { summary: "S", strengths: "", concerns: "", questions: "", baseVersion: 0 })).toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
      expect(await draftWriteup(actor, bad)).toMatchObject({ ok: false, error: { code: "not_found" } });
    }
    expect((await auditEvents()).length).toBe(before);
  });

  it("E03-REQ-52: an admin records feedback and votes", async () => {
    const { admin, sam } = await setup();
    expect(await recordFeedback(admin, sam, FEEDBACK, NOW)).toMatchObject({ ok: true });
    expect(await recordVote(admin, sam, vote("committee", "recommended"), NOW)).toMatchObject({ ok: true });
  });

  it("AD-4: audit details hold ids, body, outcome and dates only: never feedback text, sources, notes or reasons", async () => {
    const { hm, role, sam } = await setup();
    const created = await recordFeedback(hm, sam, FEEDBACK, NOW);
    await editFeedback(hm, (created as { data: { feedbackId: string } }).data.feedbackId, { ...FEEDBACK, body: "Edited body text" }, later(1));
    await recordVote(hm, sam, vote("committee", "recommended", { note: "Secret note text" }), NOW);
    await recordVote(hm, sam, vote("committee", "recommended", { correctionReason: "Secret reason text" }), later(2));
    await recordVote(hm, sam, vote("consistory", "approved", { note: "Another note" }), later(3));
    await getApplication(hm, sam);
    await getRole(hm, role.id);

    const enums = new Set(["added", "role.manage", "open", "draft", "committee", "consistory", "recommended", "approved", TODAY]);
    for (const e of await auditEvents()) {
      expect(nonIdDetails(e.details as Record<string, unknown>, enums)).toEqual([]);
      const raw = JSON.stringify(e.details);
      for (const text of [FEEDBACK.body, FEEDBACK.source, "Edited body text", "Secret note text", "Secret reason text", "Another note"]) {
        expect(raw).not.toContain(text);
      }
    }
    // History from/to hold enum values only; no reason or text.
    const rows = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, sam));
    for (const h of rows.filter((r) => r.kind.startsWith("vote_") || r.kind === "committee_feedback_added")) {
      expect([null, "edited", "recommended", "approved", "declined"]).toContain(h.fromValue);
      expect([null, "recommended", "approved", "declined"]).toContain(h.toValue);
      expect(h.reason).toBeNull();
    }
  });

  it("append-only: the app role (hiring_app) may not UPDATE application_vote; it may still DELETE (E06's purge)", async () => {
    const { hm, sam } = await setup();
    await recordVote(hm, sam, vote("committee", "recommended"), NOW);
    const error = await getDb()
      .execute(sql`UPDATE application_vote SET outcome = 'declined'`)
      .then(
        () => null,
        (e: unknown) => ((e as { cause?: unknown }).cause ?? e) as { code?: string; message: string },
      );
    expect(error?.code).toBe("42501");
    expect(error?.message).toMatch(/permission denied/);
    expect((await voteRows())[0].outcome).toBe("recommended");
    // Feedback keeps UPDATE (edits); votes keep DELETE.
    await getDb().execute(sql`UPDATE committee_feedback SET source = source`);
    await getDb().execute(sql`DELETE FROM application_vote`);
    expect(await voteRows()).toHaveLength(0);
  });
});
