// Sending a step, answering it and asking again.

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getApplicantPage } from "@/data/access/applicant";
import { saveAutomaticEmail } from "@/data/access/automatic-emails";
import { getApplication } from "@/data/access/candidates";
import { getRole } from "@/data/access/roles";
import { NO_EMAIL_FOR_STEP, reopenStep, saveSteps, sendStep, STEP_EMAIL_SUBJECT } from "@/data/access/steps";
import { submitQuestionnaire } from "@/data/access/step-submissions";
import { message } from "@/data/comms/schema";
import { ANSWER_REQUIRED } from "@/data/hiring/answers";
import { listHistoryTx } from "@/data/hiring/history-list";
import { applicationHistory, candidateStep, stepSubmission } from "@/data/hiring/schema";
import { type CandidateStep } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, clearEmails, readEmails } from "./helpers";
import { SAM, Q_TEXT, ANSWERS, questionnaire, postStep, answerKey, runTasks, lastToken, setup, sendAndOpen, suiteHooks } from "./steps-setup";

describe("story 4.3: role steps and the questionnaire", () => {
  suiteHooks();

  it("E04-REQ-28: sending a questionnaire makes it To do, writes history, records the event and emails a fresh personal link (redacted in storage)", async () => {
    const { hm, steps, applicationId } = await setup();
    const q = steps[0];
    const sent = await sendStep(hm, applicationId, q.id);
    expect(sent).toMatchObject({ ok: true, data: { stepId: q.id, kind: "questionnaire", resent: false } });
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.applicationId, applicationId));
    expect(row).toMatchObject({ status: "sent", sentBy: hm.userId, stepId: q.id });
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
    expect(history.filter((h) => h.kind === "step_sent")).toEqual([expect.objectContaining({ actorUserId: hm.userId, toValue: q.id, subjectId: row.id })]);
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.find((h) => h.kind === "step_sent")!.to).toBe("Ministry questionnaire");

    await runTasks();
    const [email] = (await readEmails()).filter((e) => e.to === SAM.email && e.subject === STEP_EMAIL_SUBJECT);
    expect(email.subject).toBe(STEP_EMAIL_SUBJECT);
    expect(email.text).toContain("Youth Pastor");
    expect(email.text).toContain("Ministry questionnaire");
    const token = await lastToken();
    const [stored] = await getDb().select().from(message).where(and(eq(message.applicationId, applicationId), eq(message.kind, "step_sent")));
    expect(stored).toMatchObject({ kind: "step_sent", redacted: true, status: "sent" });
    expect(stored.body).toContain("[personal link]");
    const event = (await auditEvents()).find((e) => e.action === "candidate_step.sent");
    expect(event).toMatchObject({
      actorUserId: hm.userId,
      outcome: "allowed",
      recordId: applicationId,
      details: { applicationId, stepId: q.id, candidateStepId: row.id, kind: "questionnaire", resent: false, messageId: stored.id },
    });
    expect((await auditEvents()).find((e) => e.action === "applicant_link.issued" && e.details.reason === "step_sent")!.details).toMatchObject({ actor: "system", messageId: stored.id });
    // The link opens the applicant's page with the step To do.
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps.map((s) => [s.title, s.state])).toEqual([
      ["Ministry questionnaire", "to_do"],
      ["Intro video", "waiting"],
      ["Assessments", "waiting"],
    ]);
    // Send again while To do: same row, new email.
    expect(await sendStep(hm, applicationId, q.id)).toMatchObject({ ok: true, data: { resent: true } });
    expect(await getDb().select().from(candidateStep)).toHaveLength(1);
    // Story 4.4: intro video and assessments steps can be sent too.
    expect(await sendStep(hm, applicationId, steps[1].id)).toMatchObject({ ok: true, data: { kind: "intro_video", resent: false } });
  });

  it("an edited step email's wording is the one sent; the link is still redacted in storage", async () => {
    const { hm, steps, applicationId } = await setup();
    const saved = await saveAutomaticEmail(hm, "step_sent", { subject: "Next for {role}", body: "Please do {step_title} for {role}: {applicant_link}" });
    expect(saved.ok).toBe(true);
    expect((await sendStep(hm, applicationId, steps[0].id)).ok).toBe(true);
    await runTasks();
    const email = (await readEmails()).find((e) => e.to === SAM.email && e.subject === "Next for Youth Pastor")!;
    expect(email.text).toMatch(/^Please do Ministry questionnaire for Youth Pastor: https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}$/);
    const [stored] = await getDb().select().from(message).where(and(eq(message.applicationId, applicationId), eq(message.kind, "step_sent")));
    expect(stored.body).toMatch(/^Please do Ministry questionnaire for Youth Pastor: \S+\[personal link\]$/);
  });

  it("E04-REQ-28: a candidate with no email address can't be sent a step: refused with a message, nothing changes", async () => {
    const { hm, role, steps } = await setup();
    const noEmail = await addCandidateOk(hm, role.id, { name: "Pat Paper", email: "", phone: "", source: "" });
    const before = (await auditEvents()).length;
    const refused = await sendStep(hm, noEmail, steps[0].id);
    expect(refused).toEqual({ ok: false, error: { code: "no_email", message: NO_EMAIL_FOR_STEP } });
    expect(await getDb().select().from(candidateStep).where(eq(candidateStep.applicationId, noEmail))).toEqual([]);
    expect(await getDb().select().from(message).where(eq(message.applicationId, noEmail))).toEqual([]);
    expect((await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, noEmail))).map((h) => h.kind)).toEqual(["added"]);
    expect((await auditEvents()).length).toBe(before);
  });

  it("E04-REQ-29, 30: a missing required answer is a 400 field message; then the step is completed with the answers, history and event", async () => {
    const { hm, steps, applicationId } = await setup();
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    const cookie = { cookie: `hd_applicant=${token}`, "cf-connecting-ip": "203.0.113.7" };

    const missing = await postStep(q.id, { answers: { [answerKey(q.questions[0])]: ANSWERS.short } }, cookie);
    expect(missing).toMatchObject({ status: 400, cacheControl: "private, no-store", body: { ok: false, error: { fields: { [answerKey(q.questions[2])]: ANSWER_REQUIRED } } } });
    expect(await getDb().select().from(stepSubmission)).toEqual([]);

    const done = await postStep(
      q.id,
      { answers: { [answerKey(q.questions[0])]: ANSWERS.short, [answerKey(q.questions[2])]: ANSWERS.longReq.replace("\n", "\r\n") } },
      cookie,
    );
    expect(done).toEqual({ status: 200, body: { ok: true }, cacheControl: "private, no-store" });
    const [row] = await getDb().select().from(candidateStep);
    expect(row.status).toBe("completed");
    expect(row.completedAt).toBeInstanceOf(Date);
    const [submission] = await getDb().select().from(stepSubmission);
    expect(submission.content).toEqual({
      kind: "questionnaire",
      answers: [
        { questionId: q.questions[0].id, label: Q_TEXT.short, long: false, answer: ANSWERS.short },
        { questionId: q.questions[1].id, label: Q_TEXT.longOpt, long: true, answer: "" },
        { questionId: q.questions[2].id, label: Q_TEXT.longReq, long: true, answer: ANSWERS.longReq },
      ],
    });
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
    expect(history.filter((h) => h.kind === "step_submitted")).toEqual([expect.objectContaining({ actorUserId: null, toValue: q.id })]);
    const event = (await auditEvents()).find((e) => e.action === "candidate_step.submitted");
    expect(event).toMatchObject({
      actorUserId: null,
      outcome: "allowed",
      recordId: applicationId,
      details: { stepId: q.id, candidateStepId: row.id, submissionId: submission.id, kind: "questionnaire", answerCount: 2, questionCount: 3, applicationId, actor: "applicant" },
    });
    // The applicant's page shows it Sent with their answers.
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps[0]).toMatchObject({ state: "sent", answers: submission.content.kind === "questionnaire" ? submission.content.answers : null, questions: [] });
  });

  it("E04-REQ-31: a completed step is final for the applicant: resubmitting is refused (step_completed) and recorded", async () => {
    const { hm, steps, applicationId } = await setup();
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    const answers = { [answerKey(q.questions[0])]: ANSWERS.short, [answerKey(q.questions[2])]: ANSWERS.longReq };
    expect((await submitQuestionnaire(token, q.id, answers, { ip: null })).status).toBe(200);
    const again = await submitQuestionnaire(token, q.id, { ...answers, [answerKey(q.questions[0])]: "Changed my mind" }, { ip: null });
    expect(again).toEqual({ status: 409, body: { ok: false, error: { code: "step_completed", message: "You already sent this step." } } });
    expect(await getDb().select().from(stepSubmission)).toHaveLength(1);
    const refusal = (await auditEvents()).filter((e) => e.action === "candidate_step.submitted" && e.outcome === "refused");
    expect(refusal).toEqual([expect.objectContaining({ recordId: applicationId, details: expect.objectContaining({ rule: "step_completed", applicationId, actor: "applicant" }) })]);
  });

  it("E04-REQ-32: Ask again keeps the earlier submission (superseded, still shown), makes the step To do, writes history and emails", async () => {
    const { hm, steps, applicationId } = await setup({ steps: [questionnaire(), questionnaire({ title: "Second questionnaire" })] });
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    const answers = { [answerKey(q.questions[0])]: ANSWERS.short, [answerKey(q.questions[2])]: ANSWERS.longReq };
    expect((await submitQuestionnaire(token, q.id, answers, { ip: null })).status).toBe(200);
    // Asking again on a questionnaire that is sent but not answered is refused.
    expect((await sendStep(hm, applicationId, steps[1].id)).ok).toBe(true);
    expect(await reopenStep(hm, applicationId, steps[1].id)).toMatchObject({ ok: false, error: { code: "step_not_completed" } });
    // Send on a completed step points to Ask again.
    expect(await sendStep(hm, applicationId, q.id)).toMatchObject({ ok: false, error: { code: "step_completed" } });

    await clearEmails();
    const reopened = await reopenStep(hm, applicationId, q.id);
    expect(reopened).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    const [row] = await getDb().select().from(candidateStep);
    expect(row).toMatchObject({ status: "sent", completedAt: null });
    const [old] = await getDb().select().from(stepSubmission);
    expect(old.supersededAt).toBeInstanceOf(Date);
    expect((await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId))).map((h) => h.kind)).toContain("step_reopened");
    const reopenedEvent = (await auditEvents()).find((e) => e.action === "candidate_step.reopened")!;
    expect(reopenedEvent.details).toMatchObject({ supersededCount: 1, stepId: q.id });
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.issued").at(-1)!.details).toMatchObject({
      reason: "step_sent",
      actor: "system",
      messageId: reopenedEvent.details.messageId,
    });
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.find((h) => h.kind === "step_reopened")!.to).toBe("Ministry questionnaire");
    await runTasks();
    const newToken = await lastToken();
    const page = await getApplicantPage(newToken, { ip: null });
    expect(page.state === "ok" && page.view.steps[0].state).toBe("to_do");
    // Answer again: two submissions, the newest live, the earlier still shown.
    expect((await submitQuestionnaire(newToken, q.id, { ...answers, [answerKey(q.questions[0])]: "Grace Fellowship" }, { ip: null })).status).toBe(200);
    const profile = await getApplication(hm, applicationId);
    const view = profile!.steps[0];
    // (The second questionnaire is still To do.)
    expect(view.state).toBe("completed");
    expect(view.submissions.map((s) => [s.supersededAt === null, s.answers[0].answer])).toEqual([
      [true, "Grace Fellowship"],
      [false, ANSWERS.short],
    ]);
  });

  it("E04-REQ-36: the profile shows each step's state, dates and answers with the question text; the role list counts steps", async () => {
    const { hm, role, steps, applicationId } = await setup();
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    const token = await sendAndOpen(hm, applicationId, q.id);
    expect((await submitQuestionnaire(token, q.id, { [answerKey(q.questions[0])]: ANSWERS.short, [answerKey(q.questions[2])]: ANSWERS.longReq }, { ip: null })).status).toBe(200);
    // The role changes the question's text later: the profile still shows the text as asked.
    await saveSteps(hm, role.id, { candidateSteps: [{ ...q, questions: q.questions.map((x) => ({ ...x, label: `${x.label} (edited)` })) }], formQuestions: [] });

    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps.map((s) => [s.step.title, s.state, s.sentByName, s.sentAt !== null, s.completedAt !== null])).toEqual([
      ["Ministry questionnaire", "completed", "Hana Manager", true, true],
      ["Intro video", "not_sent", null, false, false],
      ["Assessments", "not_sent", null, false, false],
    ]);
    expect(profile!.steps[0].submissions[0].answers.map((a) => a.label)).toEqual([Q_TEXT.short, Q_TEXT.longOpt, Q_TEXT.longReq]);
    expect((await auditEvents()).filter((e) => e.action === "application.viewed").at(-1)!.details).toMatchObject({ stepCount: 3 });

    const rolePage = await getRole(hm, role.id);
    // Every kind counts (story 4.4).
    expect(rolePage!.stepCounts[applicationId]).toMatchObject({ completed: 1, total: 3 });
  });
});
