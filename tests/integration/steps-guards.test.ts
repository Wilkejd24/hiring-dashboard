// What a step refuses.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { getApplicantPage } from "@/data/access/applicant";
import { getApplication } from "@/data/access/candidates";
import { getRole, updateRolePublic } from "@/data/access/roles";
import { reopenStep, saveSteps, sendStep } from "@/data/access/steps";
import { submitQuestionnaire } from "@/data/access/step-submissions";
import { application, candidateStep, stepSubmission } from "@/data/hiring/schema";
import { type CandidateStep } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, openRole } from "./helpers";
import { ANSWERS, FORM_TEXT, questionnaire, video, formQuestions, apply, postStep, answerKey, people, setup, sendAndOpen, suiteHooks } from "./steps-setup";

describe("story 4.3: role steps and the questionnaire", () => {
  suiteHooks();

  it("E04-REQ-39: an interviewer is refused (and recorded) sending, asking again or editing steps, and reads steps and answers", async () => {
    const { hm, interviewer, role, steps, applicationId } = await setup();
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    expect((await submitQuestionnaire(token, q.id, { [answerKey(q.questions[0])]: ANSWERS.short, [answerKey(q.questions[2])]: ANSWERS.longReq }, { ip: null })).status).toBe(200);

    expect(await sendStep(interviewer, applicationId, q.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await reopenStep(interviewer, applicationId, q.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveSteps(interviewer, role.id, { candidateSteps: [], formQuestions: [] })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused" && e.actorUserId === interviewer.userId).map((e) => [e.action, e.details.permission]);
    expect(refused).toEqual([
      ["candidate_step.sent", "candidate_step.manage"],
      ["candidate_step.reopened", "candidate_step.manage"],
      ["role.steps_changed", "role.manage"],
    ]);
    const [row] = await getDb().select().from(candidateStep);
    expect(row.status).toBe("completed");
    const profile = await getApplication(interviewer, applicationId);
    expect(profile!.steps[0].submissions[0].answers[0].answer).toBe(ANSWERS.short);
  });

  it("INV-8: a step id from another application's role is refused (unknown_step) and nothing is stored", async () => {
    const { hm, steps, applicationId } = await setup();
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    // Another role with its own questionnaire; Sam's link is for the first application only.
    const other = await openRole(hm, "Organist");
    const otherQ = questionnaire({ title: "Organ questionnaire" });
    await saveSteps(hm, other.id, { candidateSteps: [otherQ], formQuestions: [] });
    const otherApp = await addCandidateOk(hm, other.id, { name: "Olive Other", email: "olive@example.org", phone: "", source: "" });
    expect((await sendStep(hm, otherApp, otherQ.id)).ok).toBe(true);

    const answers = Object.fromEntries(otherQ.questions.map((x) => [answerKey(x), "Bach"]));
    expect(await submitQuestionnaire(token, otherQ.id, answers, { ip: null })).toMatchObject({ status: 409, body: { error: { code: "unknown_step" } } });
    expect(await submitQuestionnaire(token, "not-a-uuid", answers, { ip: null })).toMatchObject({ status: 409, body: { error: { code: "unknown_step" } } });
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    const otherRow = (await getDb().select().from(candidateStep).where(eq(candidateStep.applicationId, otherApp)))[0];
    expect(otherRow.status).toBe("sent");
    expect((await auditEvents()).filter((e) => e.action === "candidate_step.submitted").map((e) => [e.outcome, e.details.rule, e.recordId])).toEqual([
      ["refused", "unknown_step", applicationId],
      ["refused", "unknown_step", applicationId],
    ]);
  });

  it("a step not sent yet, a closed application and a dead link are refused; the route checks origin and size", async () => {
    const { hm, steps, applicationId } = await setup({ steps: [questionnaire(), questionnaire({ title: "Second" })] });
    const [q1, q2] = steps as Extract<CandidateStep, { kind: "questionnaire" }>[];
    const token = await sendAndOpen(hm, applicationId, q1.id);
    const fill = (q: typeof q1) => Object.fromEntries(q.questions.map((x) => [answerKey(x), "Yes"]));
    expect(await submitQuestionnaire(token, q2.id, fill(q2), { ip: null })).toMatchObject({ status: 409, body: { error: { code: "step_not_sent" } } });
    expect(await submitQuestionnaire("A".repeat(43), q1.id, fill(q1), { ip: null })).toMatchObject({ status: 403, body: { error: { code: "link_refused" } } });
    expect(await submitQuestionnaire(null, q1.id, fill(q1), { ip: null })).toMatchObject({ status: 403 });

    expect((await postStep(q1.id, { answers: fill(q1) }, { origin: "https://evil.example", cookie: `hd_applicant=${token}` })).status).toBe(403);
    const big = await postStep(q1.id, { answers: fill(q1) }, { "content-length": String(3_000_000), cookie: `hd_applicant=${token}` });
    expect(big.status).toBe(413);

    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No", decidedAt: new Date() }).where(eq(application.id, applicationId));
    expect(await submitQuestionnaire(token, q1.id, fill(q1), { ip: null })).toMatchObject({ status: 409, body: { error: { code: "application_closed" } } });
    // A closed application shows a sent step as waiting, not To do.
    const closedPage = await getApplicantPage(token, { ip: null });
    expect(closedPage.state === "ok" && closedPage.view.steps[0].state).toBe("waiting");
    expect(await sendStep(hm, applicationId, q2.id)).toMatchObject({ ok: false, error: { code: "application_closed" } });
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
  });

  it("step_not_answerable: a real step of another kind in the applicant's own version is refused as not answerable with this form", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[0].id);
    expect(await submitQuestionnaire(token, steps[1].id, {}, { ip: null })).toEqual({
      status: 409,
      body: { ok: false, error: { code: "step_not_answerable", message: "This step is answered with a different form. Reload the page." } },
    });
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "candidate_step.submitted").map((e) => [e.outcome, e.details.rule])).toEqual([["refused", "step_not_answerable"]]);
  });

  it("stale_setup: a steps save from an editor loaded before another save is refused; without the version it still saves", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    const page = await getRole(hm, role.id);
    const loaded = page!.role.currentVersion.version;
    expect((await saveSteps(hm, role.id, { candidateSteps: [questionnaire()], formQuestions: [], version: loaded })).ok).toBe(true);
    const stale = await saveSteps(hm, role.id, { candidateSteps: [video()], formQuestions: [], version: loaded });
    expect(stale).toEqual({ ok: false, error: { code: "stale_setup", message: "Someone else changed this role's setup. Reload to see their changes." } });
    const after = await getRole(hm, role.id);
    expect(after!.role.currentVersion.definition.candidateSteps!.map((s) => s.kind)).toEqual(["questionnaire"]);
    // The returned definition is what was stored: trimmed, with defaults.
    const saved = await saveSteps(hm, role.id, {
      candidateSteps: [{ id: uuidv7(), kind: "intro_video", title: "  Video  " }],
      formQuestions: [],
      version: after!.role.currentVersion.version,
    });
    expect(saved.ok && saved.data.definition.candidateSteps).toEqual([expect.objectContaining({ title: "Video", instructions: "", openOnApply: false })]);
  });

  it("form_changed: questions changed after the page loaded answer 409 and record intake.refused", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true });
    const oldForm = formQuestions();
    await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: oldForm });
    // The page was loaded with the old questions; the role then gets a new required one.
    const added = { id: uuidv7(), label: FORM_TEXT.req, help: "", required: true };
    await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: [added] });
    const answer = await apply(role.id, { [answerKey(oldForm[0])]: "North", [answerKey(oldForm[1])]: "" });
    expect(answer).toEqual({
      status: 409,
      body: { ok: false, error: { code: "form_changed", message: "This form changed while you were filling it in. Reload the page to see its questions." } },
    });
    expect(await getDb().select().from(application)).toHaveLength(0);
    const refusedRows = (await auditEvents()).filter((e) => e.action === "intake.refused");
    expect(refusedRows).toEqual([expect.objectContaining({ outcome: "refused", details: expect.objectContaining({ reason: "invalid_input", fields: [answerKey(added)] }) })]);
  });
});
