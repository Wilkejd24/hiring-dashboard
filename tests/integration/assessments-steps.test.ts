// The applicant's intro video and assessments steps.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getApplicantPage } from "@/data/access/applicant";
import { getApplication } from "@/data/access/candidates";
import { listDocuments } from "@/data/access/documents";
import { getRole, updateRolePublic } from "@/data/access/roles";
import { reopenStep, saveSteps, sendStep } from "@/data/access/steps";

import { listHistoryTx } from "@/data/hiring/history-list";
import { application, assessmentResult, candidateStep, stepSubmission } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, openRole } from "./helpers";
import {
  PDF,
  LOOM,
  SECRETS,
  step,
  DOCX,
  fileOf,
  apply,
  postJson,
  postAssessments,
  store,
  runTasks,
  lastToken,
  people,
  setup,
  sendAndOpen,
  suiteHooks,
} from "./assessments-setup";

describe("story 4.4: intro video and assessments", () => {
  suiteHooks();

  it("E04-REQ-33: the intro video step: bad links are field messages; an https Loom link with a note completes it; the profile shows a new-tab link and the note", async () => {
    const { hm, steps, applicationId } = await setup();
    const [video] = steps;
    const token = await sendAndOpen(hm, applicationId, video.id);
    for (const [url, message] of [
      ["http://www.loom.com/share/x", "Use a link that starts with https://."],
      ["javascript:alert(1)", "Use a link that starts with https://."],
      [`https://www.loom.com/share/${"x".repeat(2000)}`, "Keep the link under 2,001 characters."],
    ] as const) {
      expect(await postJson(video.id, { kind: "intro_video", url, note: SECRETS.videoNote }, token)).toEqual({
        status: 400,
        body: { ok: false, error: { code: "invalid_input", message: "Check the highlighted fields.", fields: { url: message } } },
      });
    }
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(await postJson(video.id, { kind: "intro_video", url: LOOM, note: SECRETS.videoNote }, token)).toEqual({ status: 200, body: { ok: true } });
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.stepId, video.id));
    expect(row).toMatchObject({ status: "completed", kind: "intro_video" });
    const [submission] = await getDb().select().from(stepSubmission);
    expect(submission.content).toEqual({ kind: "intro_video", url: LOOM, note: SECRETS.videoNote });
    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps[0]).toMatchObject({ state: "completed", submissions: [{ video: { url: LOOM, note: SECRETS.videoNote }, answers: [], results: [] }] });
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps[0]).toMatchObject({ state: "sent", video: { url: LOOM, note: SECRETS.videoNote } });
    expect((await auditEvents()).find((e) => e.action === "candidate_step.submitted" && e.outcome === "allowed")!.details).toMatchObject({ kind: "intro_video", stepId: video.id });
    // Final once sent (D9).
    expect(await postJson(video.id, { kind: "intro_video", url: LOOM, note: "" }, token)).toMatchObject({ status: 409, body: { error: { code: "step_completed" } } });
    // The role list counts it.
    expect((await getRole(hm, profile!.role.id))!.stepCounts[applicationId]).toEqual({ completed: 1, total: 2, sent: 0 });
  });

  it("E04-REQ-34: the assessments step: CliftonStrengths top 5 and a PDF complete it; results source step; the file is a document of the application", async () => {
    const { hm, steps, applicationId } = await setup();
    const assess = steps[1];
    const token = await sendAndOpen(hm, applicationId, assess.id);
    const top5 = ["Achiever", "Learner", "Strategic", "Relator", "Input"];
    // Nothing filled in: refused, nothing stored.
    expect(await postAssessments(assess.id, {}, {}, token)).toMatchObject({ status: 400, body: { error: { code: "invalid_input" } } });
    // A bad file: refused naming it, nothing stored.
    expect(await postAssessments(assess.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(DOCX, SECRETS.docxName) }, token)).toMatchObject({
      status: 400,
      body: { error: { fields: { a_disc_file: `"${SECRETS.docxName}" isn't a PDF, JPEG or PNG file.` } } },
    });
    expect(store.keys()).toHaveLength(1); // the resume only
    const fields = Object.fromEntries(top5.map((t, i) => [`a_clifton_strengths_themes_${i + 1}`, t]));
    const answer = await postAssessments(assess.id, { ...fields, a_clifton_strengths_notes: SECRETS.stepNotes }, { a_clifton_strengths_file: fileOf(PDF, SECRETS.pdfName) }, token);
    expect(answer).toEqual({ status: 200, body: { ok: true } });
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.stepId, assess.id));
    expect(row.status).toBe("completed");
    const results = await getDb().select().from(assessmentResult);
    expect(results).toEqual([expect.objectContaining({ assessment: "clifton_strengths", fields: { themes: top5 }, notes: SECRETS.stepNotes, source: "step", documentId: expect.any(String) })]);
    const [submission] = await getDb().select().from(stepSubmission);
    expect(submission.content).toEqual({ kind: "assessments", resultIds: [results[0].id] });
    const docs = await listDocuments(hm, applicationId);
    expect(docs.map((d) => d.fileName)).toEqual(["resume.pdf", SECRETS.pdfName]);
    expect((await auditEvents()).find((e) => e.action === "candidate_step.submitted" && e.outcome === "allowed")!.details).toMatchObject({ kind: "assessments", assessmentCount: 1, fileCount: 1 });
    const history = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(history.find((h) => h.kind === "step_submitted")!.to).toBe("Assessments");
    expect(history.find((h) => h.kind === "document_added" && h.to === SECRETS.pdfName)!.actorUserId).toBeNull();
    // The profile's step shows the results; the applicant's page shows what they sent.
    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps[1].submissions[0].results.map((r) => r.id)).toEqual([results[0].id]);
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps[1]).toMatchObject({ state: "sent", results: [{ title: "CliftonStrengths", summary: top5.join(", "), hasFile: true }] });
  });

  it("INV-8: an applicant posting to another application's step is refused (unknown_step); nothing stored, stored files deleted", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[0].id);
    // Another role, another applicant's steps.
    const other = await openRole(hm, "Worship Leader");
    await updateRolePublic(hm, other.id, { publicDescription: "Lead worship.", takesApplications: true });
    const otherSteps = [step("intro_video"), step("assessments")];
    await saveSteps(hm, other.id, { candidateSteps: otherSteps, formQuestions: [] });
    expect((await apply(other.id, {}, {}, { name: "Pat Other", email: "pat.other@example.org" })).status).toBe(200);
    const [otherApp] = await getDb().select().from(application).where(eq(application.roleId, other.id));
    expect((await sendStep(hm, otherApp.id, otherSteps[1].id)).ok).toBe(true);
    await runTasks();
    const keysBefore = store.keys().length;
    expect(await postJson(otherSteps[0].id, { kind: "intro_video", url: LOOM, note: "" }, token)).toMatchObject({ status: 409, body: { error: { code: "unknown_step" } } });
    expect(await postAssessments(otherSteps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, token)).toMatchObject({
      status: 409,
      body: { error: { code: "unknown_step" } },
    });
    expect(store.keys()).toHaveLength(keysBefore);
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect(
      (await auditEvents()).filter((e) => e.action === "candidate_step.submitted").map((e) => [e.outcome, e.details.rule, e.details.applicationId]),
    ).toEqual([
      ["refused", "unknown_step", applicationId],
      ["refused", "unknown_step", applicationId],
    ]);
    // A dead link stores nothing either.
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, "x".repeat(43))).toMatchObject({ status: 403 });
    expect(store.keys()).toHaveLength(keysBefore);
  });

  it("an assessments step sent with the other kind's form, and a step not sent, are refused", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[0].id);
    expect(await postAssessments(steps[0].id, { a_disc_primary: "D" }, {}, token)).toMatchObject({ status: 409, body: { error: { code: "step_not_answerable" } } });
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, {}, token)).toMatchObject({ status: 409, body: { error: { code: "step_not_sent" } } });
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
  });

  it("E04-REQ-27: intro video and assessments steps open on apply are To do at once", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true });
    await saveSteps(hm, role.id, { candidateSteps: [step("intro_video", true), step("assessments", true)], formQuestions: [] });
    expect((await apply(role.id)).status).toBe(200);
    await runTasks();
    const token = await lastToken();
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps.map((s) => [s.kind, s.state])).toEqual([
      ["intro_video", "to_do"],
      ["assessments", "to_do"],
    ]);
  });

  it("review: Ask again on an assessments step, resubmitted without DISC: the earlier DISC is superseded", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_disc_primary: "D", a_enneagram_type: "1" }, {}, token)).status).toBe(200);
    expect((await reopenStep(hm, applicationId, steps[1].id)).ok).toBe(true);
    await runTasks();
    const again = await lastToken();
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "2" }, {}, again)).status).toBe(200);
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.fields])).toEqual([["enneagram", { type: 2 }]]);
  });
});
