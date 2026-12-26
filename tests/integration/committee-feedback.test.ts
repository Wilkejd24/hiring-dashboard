// Recording and editing committee feedback.

import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { editFeedback, recordFeedback } from "@/data/access/committee";
import { auditEvents, resetDatabase } from "./helpers";
import { NOW, TODAY, TOMORROW, later, FEEDBACK, setup, feedbackRows, historyOf, events } from "./committee-setup";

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
