// Who may record feedback and votes, and what is logged.

import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { editFeedback, recordFeedback, recordVote } from "@/data/access/committee";
import { getRole } from "@/data/access/roles";
import { draftWriteup, saveWriteup } from "@/data/access/writeups";
import { user } from "@/data/core/schema";
import { applicationHistory } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, nonIdDetails, resetDatabase } from "./helpers";
import { NOW, TODAY, later, FEEDBACK, setup, vote, feedbackRows, voteRows, events } from "./committee-setup";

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
