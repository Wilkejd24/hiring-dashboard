// Results recorded and corrected by staff.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { recordAssessment } from "@/data/access/assessments";
import { getApplication } from "@/data/access/candidates";
import { issueDocumentLink } from "@/data/access/document-links";
import { reopenStep } from "@/data/access/steps";
import { listHistoryTx } from "@/data/hiring/history-list";
import { applicationHistory, assessmentResult } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents } from "./helpers";
import { PDF, SECRETS, fileOf, postAssessments, runTasks, lastToken, setup, sendAndOpen, suiteHooks } from "./assessments-setup";

describe("story 4.4: intro video and assessments", () => {
  suiteHooks();

  it("E04-REQ-35, 37: the hiring manager records DISC D/I, then corrects it to I/S: the first is superseded, history and events twice", async () => {
    const { hm, applicationId } = await setup();
    const first = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "D", a_disc_secondary: "I", a_disc_notes: SECRETS.staffNotes } });
    expect(first).toMatchObject({ ok: true, data: { assessment: "disc", supersededCount: 0 } });
    const second = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "I", a_disc_secondary: "S" } });
    expect(second).toMatchObject({ ok: true, data: { assessment: "disc", supersededCount: 1 } });
    const rows = await getDb().select().from(assessmentResult);
    expect(rows).toHaveLength(2);
    const old = rows.find((r) => r.id === (first.ok ? first.data.resultId : ""))!;
    const current = rows.find((r) => r.id === (second.ok ? second.data.resultId : ""))!;
    expect(old.supersededAt).not.toBeNull();
    expect(old.fields).toEqual({ primary: "D", secondary: "I" });
    expect(current).toMatchObject({ supersededAt: null, fields: { primary: "I", secondary: "S" }, source: "staff", recordedBy: hm.userId });
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
    expect(history.filter((h) => h.kind === "assessment_recorded").map((h) => [h.actorUserId, h.toValue])).toEqual([
      [hm.userId, "DISC"],
      [hm.userId, "DISC"],
    ]);
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.filter((h) => h.kind === "assessment_recorded").map((h) => h.to)).toEqual(["DISC", "DISC"]);
    const events = (await auditEvents()).filter((e) => e.action === "assessment.recorded");
    expect(events.map((e) => [e.outcome, e.actorUserId, e.details.assessment, e.details.source, e.details.supersededCount])).toEqual([
      ["allowed", hm.userId, "disc", "staff", 0],
      ["allowed", hm.userId, "disc", "staff", 1],
    ]);
    // Bad values and an empty result are field messages; nothing stored.
    expect(await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "S", a_disc_secondary: "S" } })).toMatchObject({ ok: false, error: { fields: { a_disc_secondary: expect.any(String) } } });
    expect(await recordAssessment(hm, applicationId, { assessment: "disc", fields: {} })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await recordAssessment(hm, applicationId, { assessment: "mbti", fields: {} })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await getDb().select().from(assessmentResult)).toHaveLength(2);
  });

  it("E04-REQ-36: results from the form, the step and staff: the current per assessment with source and date, earlier ones kept, files by a 5-minute link", async () => {
    const { hm, steps, applicationId } = await setup(
      { a_enneagram_type: "4", a_other_name: SECRETS.otherName, a_other_result: SECRETS.otherResult },
      { a_enneagram_file: fileOf(PDF, SECRETS.pdfName) },
    );
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "4", a_enneagram_wing: "3" }, {}, token)).status).toBe(200);
    expect((await recordAssessment(hm, applicationId, { assessment: "working_genius", fields: { a_working_genius_geniuses_1: "Wonder", a_working_genius_competencies_1: "Tenacity" } })).ok).toBe(true);
    const profile = await getApplication(hm, applicationId);
    const live = profile!.assessments.filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.source]).sort()).toEqual([
      ["enneagram", "step"],
      ["other", "form"],
      ["working_genius", "staff"],
    ]);
    expect(live.find((r) => r.assessment === "working_genius")!.recordedByName).toBe("Hana Manager");
    const earlier = profile!.assessments.filter((r) => r.supersededAt !== null);
    expect(earlier).toEqual([expect.objectContaining({ assessment: "enneagram", source: "form", document: { id: expect.any(String), fileName: SECRETS.pdfName, mediaType: "application/pdf", sizeBytes: expect.any(Number) } })]);
    expect((await auditEvents()).filter((e) => e.action === "application.viewed").at(-1)!.details).toMatchObject({ assessmentCount: 3 });
    const link = await issueDocumentLink(hm, earlier[0].document!.id, "attachment");
    expect(link).toMatchObject({ ok: true, data: { url: expect.stringMatching(/^\/files\//) } });
    if (link.ok) expect(link.data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(5 * 60 * 1000 + 1000);
    // "Other" with another name is its own result, not a correction.
    expect((await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "StrengthsFinder 1.0", a_other_result: "Maximizer" } })).ok).toBe(true);
    expect((await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null)).toHaveLength(2);
  });

  it("E04-REQ-39: an interviewer recording a result is refused and recorded; the interviewer reads results", async () => {
    const { interviewer, applicationId } = await setup({ a_disc_primary: "C" });
    expect(await recordAssessment(interviewer, applicationId, { assessment: "disc", fields: { a_disc_primary: "D" } })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await auditEvents()).filter((e) => e.action === "assessment.recorded").map((e) => [e.outcome, e.actorUserId])).toEqual([["refused", interviewer.userId]]);
    expect(await getDb().select().from(assessmentResult)).toHaveLength(1);
    const profile = await getApplication(interviewer, applicationId);
    expect(profile!.assessments.map((r) => [r.assessment, r.fields])).toEqual([["disc", { primary: "C" }]]);
  });

  it("review: Other MBTI from the form, then staff record Other mbti: the first is superseded (supersededCount 1); history labels", async () => {
    const { hm, applicationId } = await setup({ a_other_name: "MBTI", a_other_result: SECRETS.otherResult, a_enneagram_type: "2" });
    expect(await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "mbti", a_other_result: "ENFP" } })).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    expect((await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null).map((r) => r.otherName)).toEqual(["mbti"]);
    expect((await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "3" } })).ok).toBe(true);
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.filter((h) => h.kind === "assessment_recorded").map((h) => h.to)).toEqual(["Enneagram", "Other (mbti)"]);
  });

  it("review: staff Correct keeps the corrected result's file; Correct of Other with an edited name supersedes it; a stale id is refused", async () => {
    const { hm, applicationId } = await setup(
      { a_enneagram_type: "4", a_other_name: SECRETS.otherName, a_other_result: SECRETS.otherResult },
      { a_enneagram_file: fileOf(PDF, SECRETS.pdfName) },
    );
    const rows = await getDb().select().from(assessmentResult);
    const enn = rows.find((r) => r.assessment === "enneagram")!;
    const other = rows.find((r) => r.assessment === "other")!;
    const corrected = await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "4", a_enneagram_wing: "3" }, corrects: enn.id });
    expect(corrected).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    const [now] = await getDb().select().from(assessmentResult).where(eq(assessmentResult.id, corrected.ok ? corrected.data.resultId : ""));
    expect(now).toMatchObject({ documentId: enn.documentId, source: "staff", fields: { type: 4, wing: 3 } });
    expect(enn.documentId).toEqual(expect.any(String));
    const renamed = await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "Renamed test", a_other_result: "x" }, corrects: other.id });
    expect(renamed).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null);
    expect(live.map((r) => r.otherName)).toEqual(["Renamed test"]);
    // The old id is no longer live: refused, nothing stored.
    expect(await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "5" }, corrects: enn.id })).toMatchObject({ ok: false, error: { code: "not_live" } });
    expect(await getDb().select().from(assessmentResult)).toHaveLength(4);
  });

  it("F-R5: a staff correction stays current when the applicant's resubmitted step leaves that assessment out", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_disc_primary: "D", a_enneagram_type: "1" }, {}, token)).status).toBe(200);
    const corrected = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "I", a_disc_secondary: "S" } });
    expect(corrected).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    expect((await reopenStep(hm, applicationId, steps[1].id)).ok).toBe(true);
    await runTasks();
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "2" }, {}, await lastToken())).status).toBe(200);
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.source, r.fields]).sort()).toEqual([
      ["disc", "staff", { primary: "I", secondary: "S" }],
      ["enneagram", "step", { type: 2 }],
    ]);
  });
});
