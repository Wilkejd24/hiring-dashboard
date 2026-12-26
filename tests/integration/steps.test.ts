// Saving a role's steps and applying with them.

import { asc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { getApplicantPage } from "@/data/access/applicant";
import { getApplication } from "@/data/access/candidates";
import { getJob } from "@/data/access/public";
import { getRole, saveStages, updateRolePublic } from "@/data/access/roles";
import { saveSteps } from "@/data/access/steps";
import { message } from "@/data/comms/schema";
import { ANSWER_REQUIRED } from "@/data/hiring/answers";
import { applicationFormAnswer, application, candidateStep, roleSetupVersion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, openRole, readEmails } from "./helpers";
import {
  SAM,
  FORM_TEXT,
  questionnaire,
  video,
  assessments,
  formQuestions,
  apply,
  answerKey,
  runTasks,
  lastToken,
  people,
  setup,
  suiteHooks,
} from "./steps-setup";

describe("story 4.3: role steps and the questionnaire", () => {
  suiteHooks();

  it("E04-REQ-22, 23: the Steps editor saves steps and questions; the stage editor's next save keeps them; field messages for bad input", async () => {
    const { hm } = await people();
    const { createRole } = await import("@/data/access/roles");
    const created = await createRole(hm, { title: "Worship Leader", worksWithMinors: false });
    if (!created.ok) throw new Error("create");
    const roleId = created.data.id;
    const q = questionnaire();
    const v = video();
    const a = assessments();
    // Add, then reorder, rename and describe: each save stores the whole list.
    expect((await saveSteps(hm, roleId, { candidateSteps: [q, v, a], formQuestions: [] })).ok).toBe(true);
    const renamed = { ...a, title: "Personality assessments", instructions: "Any you have taken." };
    const result = await saveSteps(hm, roleId, { candidateSteps: [renamed, q, v], formQuestions: [] });
    expect(result).toMatchObject({ ok: true, data: { changed: true, version: { version: 1 }, stepCount: 3, formQuestionCount: 0 } });
    let page = await getRole(hm, roleId);
    expect(page!.role.currentVersion.definition.candidateSteps!.map((s) => s.title)).toEqual(["Personality assessments", "Ministry questionnaire", "Intro video"]);
    const storedQ = page!.role.currentVersion.definition.candidateSteps![1];
    expect(storedQ.kind === "questionnaire" && storedQ.questions.map((x) => [x.required, x.long])).toEqual([
      [true, false],
      [false, true],
      [true, true],
    ]);

    // The stage editor posts the definition it loaded (without steps) plus its stages: the steps stay.
    const stale = { formatVersion: 1, stages: page!.role.currentVersion.definition.stages };
    const stages = [...stale.stages, { id: uuidv7(), name: "Reference checks" }];
    expect((await saveStages(hm, roleId, { ...stale, stages })).ok).toBe(true);
    page = await getRole(hm, roleId);
    expect(page!.role.currentVersion.definition.stages).toHaveLength(stages.length);
    expect(page!.role.currentVersion.definition.candidateSteps).toHaveLength(3);
    // And the reverse: saving steps keeps the new stage.
    expect((await saveSteps(hm, roleId, { candidateSteps: [q], formQuestions: formQuestions() })).ok).toBe(true);
    page = await getRole(hm, roleId);
    expect(page!.role.currentVersion.definition.stages.map((s) => s.name)).toContain("Reference checks");
    expect(page!.role.currentVersion.definition.formQuestions).toHaveLength(2);
    // Saving the same again changes nothing and records nothing.
    const before = (await auditEvents()).filter((e) => e.action === "role.steps_changed").length;
    const same = await saveSteps(hm, roleId, { candidateSteps: [q], formQuestions: page!.role.currentVersion.definition.formQuestions });
    expect(same).toMatchObject({ ok: true, data: { changed: false } });
    expect((await auditEvents()).filter((e) => e.action === "role.steps_changed")).toHaveLength(before);

    // Field messages.
    const empty = await saveSteps(hm, roleId, { candidateSteps: [{ ...q, title: "  " }], formQuestions: [] });
    expect(empty).toMatchObject({ ok: false, error: { code: "invalid_steps", fields: { "candidateSteps.0.title": "Give every step a title." } } });
    const noLabel = await saveSteps(hm, roleId, { candidateSteps: [{ ...q, questions: [{ ...q.questions[0], label: "" }] }], formQuestions: [{ id: uuidv7(), label: "", help: "", required: false }] });
    expect(noLabel).toMatchObject({
      ok: false,
      error: { fields: { "candidateSteps.0.questions.0.label": "Give every question a label.", "formQuestions.0.label": "Give every question a label." } },
    });
    const eleven = await saveSteps(hm, roleId, { candidateSteps: Array.from({ length: 11 }, () => video()), formQuestions: [] });
    expect(eleven).toMatchObject({ ok: false, error: { message: "A role can have at most 10 steps.", fields: { candidateSteps: "A role can have at most 10 steps." } } });
    const many = Array.from({ length: 41 }, () => ({ id: uuidv7(), label: "Q", help: "", required: false, long: false }));
    expect(await saveSteps(hm, roleId, { candidateSteps: [{ ...q, questions: many }], formQuestions: [] })).toMatchObject({
      ok: false,
      error: { fields: { "candidateSteps.0.questions": "A questionnaire can have at most 40 questions." } },
    });
    const elevenForm = Array.from({ length: 11 }, () => ({ id: uuidv7(), label: "Q", help: "", required: false }));
    expect(await saveSteps(hm, roleId, { candidateSteps: [], formQuestions: elevenForm })).toMatchObject({
      ok: false,
      error: { fields: { formQuestions: "The form can have at most 10 questions." } },
    });
    const dupId = await saveSteps(hm, roleId, { candidateSteps: [q, { ...v, id: q.id }], formQuestions: [] });
    expect(dupId).toMatchObject({ ok: false, error: { code: "invalid_steps" } });

    const events = (await auditEvents()).filter((e) => e.action === "role.steps_changed");
    expect(events.at(-1)).toMatchObject({ outcome: "allowed", recordId: roleId, details: { fromVersion: 1, toVersion: 1, stepCount: 1, formQuestionCount: 2 } });
  });

  it("E04-REQ-24: form questions are asked; a missing required answer is a 400 field message; answers are saved with the application", async () => {
    const form = formQuestions();
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true });
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: form })).ok).toBe(true);
    const job = await getJob(role.id);
    expect(job!.formQuestions.map((q) => q.label)).toEqual([FORM_TEXT.req, FORM_TEXT.opt]);

    const missing = await apply(role.id, { [answerKey(form[0])]: "", [answerKey(form[1])]: "A friend" });
    expect(missing).toEqual({ status: 400, body: { ok: false, error: { code: "invalid_input", message: "Check the highlighted fields.", fields: { [answerKey(form[0])]: ANSWER_REQUIRED } } } });
    expect(await getDb().select().from(application)).toHaveLength(0);

    // Junk `q_` fields (more than the old cap, posted first) don't push out the real answers.
    const junk = Object.fromEntries(Array.from({ length: 25 }, () => [`q_${uuidv7()}`, "spam"]));
    expect((await apply(role.id, { ...junk, q_notauuid: "spam", [answerKey(form[0])]: "  North campus  ", [answerKey(form[1])]: "" })).status).toBe(200);
    const [app] = await getDb().select().from(application);
    const [stored] = await getDb().select().from(applicationFormAnswer).where(eq(applicationFormAnswer.applicationId, app.id));
    expect(stored.content).toEqual([
      { questionId: form[0].id, label: FORM_TEXT.req, answer: "North campus" },
      { questionId: form[1].id, label: FORM_TEXT.opt, answer: "" },
    ]);
    const applied = (await auditEvents()).find((e) => e.action === "application.applied");
    expect(applied!.details).toMatchObject({ formQuestionCount: 2, openStepCount: 0 });
    // The profile shows them with the question text as asked.
    const profile = await getApplication(hm, app.id);
    expect(profile!.formAnswers).toEqual(stored.content);
  });

  it("E04-REQ-26: changing steps on an Open role with an application makes a new version; the application keeps its version's steps", async () => {
    const first = questionnaire({ title: "First questionnaire" });
    const { hm, role, applicationId } = await setup({ steps: [first] });
    const [{ setupVersionId: before }] = await getDb().select().from(application).where(eq(application.id, applicationId));
    const changed = await saveSteps(hm, role.id, { candidateSteps: [questionnaire({ title: "Second questionnaire" }), video()], formQuestions: [] });
    // Opening locked version 1 and the setup's first steps made version 2.
    expect(changed).toMatchObject({ ok: true, data: { changed: true, previousVersion: 2, version: { version: 3 } } });
    const versions = await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, role.id)).orderBy(asc(roleSetupVersion.version));
    expect(versions.map((v) => [v.version, v.lockedAt !== null])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ]);
    const [{ setupVersionId: after }] = await getDb().select().from(application).where(eq(application.id, applicationId));
    expect(after).toBe(before);
    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps.filter((s) => !s.later).map((s) => s.step.title)).toEqual(["First questionnaire"]);
    // Steps added since are offered to staff to record, never as this candidate's own.
    expect(profile!.steps.filter((s) => s.later).map((s) => [s.step.title, s.state])).toEqual([
      ["Second questionnaire", "not_sent"],
      ["Intro video", "not_sent"],
    ]);
    // A new applicant gets the new version's steps.
    expect((await apply(role.id, {}, { name: "Ned New", email: "ned.new@example.org" })).status).toBe(200);
    const [ned] = (await getDb().select().from(application).where(eq(application.roleId, role.id))).filter((a) => a.id !== applicationId);
    expect((await getApplication(hm, ned.id))!.steps.map((s) => s.step.title)).toEqual(["Second questionnaire", "Intro video"]);
  });

  it("E04-REQ-04: the apply page's role lists its steps in order (title, kind, instructions)", async () => {
    const { role, steps } = await setup();
    const job = await getJob(role.id);
    expect(job!.steps).toEqual(steps.map((s) => ({ id: s.id, kind: s.kind, title: s.title, instructions: s.instructions })));
  });

  it("E04-REQ-27: steps open on apply (any kind, story 4.4) are To do right after applying and the acknowledgment marks them ready now with the link; others wait", async () => {
    const q = questionnaire({ openOnApply: true });
    const v = { ...video(), openOnApply: true };
    const a = assessments();
    const { applicationId } = await setup({ steps: [q, v, a] });
    const rows = await getDb().select().from(candidateStep).where(eq(candidateStep.applicationId, applicationId)).orderBy(asc(candidateStep.kind));
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => [r.stepId, r.kind, r.status, r.sentBy])).toEqual([
      [v.id, "intro_video", "sent", null],
      [q.id, "questionnaire", "sent", null],
    ]);
    await runTasks();
    // Story 4.5: no interim step email; the acknowledgment carries the link.
    const emails = (await readEmails()).filter((e) => e.to === SAM.email); // staff alerts aside (Epic 16 story 1)
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: SAM.email, subject: "We received your application for Youth Pastor" });
    // Hiring manager, 2026-12-16: no steps in the email; only that something is ready to do.
    expect(emails[0].text).toContain("There is something for you to do on your application page.");
    expect(emails[0].text).not.toContain("Ministry questionnaire");
    const token = await lastToken();
    const stored = await getDb().select().from(message).where(eq(message.applicationId, applicationId));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: "acknowledgment", redacted: true });
    expect(stored[0].body).toContain("[personal link]");
    expect(stored[0].body).not.toContain(token);
    expect((await auditEvents()).find((e) => e.action === "applicant_link.issued")!.details).toMatchObject({ reason: "acknowledgment", actor: "public", messageId: stored[0].id });
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps.map((s) => s.state)).toEqual(["to_do", "to_do", "waiting"]);
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ openStepCount: 2 });
  });
});
