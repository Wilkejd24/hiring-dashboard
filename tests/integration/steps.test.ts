import { APPLY_CONTACT, splitName } from "./apply-contact";
import { and, asc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { POST as stepRoute } from "@/app/(apply)/my/steps/[stepId]/route";
import { getApplicantPage } from "@/data/access/applicant";
import { saveAutomaticEmail } from "@/data/access/automatic-emails";
import { getApplication } from "@/data/access/candidates";
import { getJob, INTAKE_CONFIRMATION } from "@/data/access/public";
import { getRole, saveStages, updateRolePublic } from "@/data/access/roles";
import { NO_EMAIL_FOR_STEP, reopenStep, saveSteps, sendStep, STEP_EMAIL_SUBJECT } from "@/data/access/steps"; import { submitQuestionnaire } from "@/data/access/step-submissions";
import { message } from "@/data/comms/schema";
import { ANSWER_REQUIRED } from "@/data/hiring/answers";
import { listHistoryTx } from "@/data/hiring/history-list";
import { applicationFormAnswer, application, applicationHistory, candidateStep, roleSetupVersion, stepSubmission } from "@/data/hiring/schema";
import { stepKinds, type CandidateStep, type FormQuestion } from "@/data/hiring/setup-definition";
import { stepRefusals } from "@/data/hiring/step-submit";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };
const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

// Question text and answers that must never reach logs or audit rows (E04-REQ-40).
const Q_TEXT = { short: "Where do you worship now zebrafinch?", longOpt: "Tell us about your faith walk marmoset", longReq: "Describe a ministry you led okapi" };
const ANSWERS = { short: "Hope Chapel quokka", longOpt: "", longReq: "Line one narwhal\nLine two axolotl" };
const FORM_TEXT = { req: "Which campus suits you pangolin?", opt: "How did you hear of us capybara?" };

const ENUMS = new Set<string>([
  ...stepKinds,
  ...stepRefusals,
  "public",
  "system",
  "applicant",
  "step_sent",
  "acknowledgment",
  "sending",
  "sent",
  "completed",
  "candidate_step.manage",
  "role.manage",
  "<5m",
  "unknown",
  "draft",
  "open",
  "publicDescription",
  "takesApplications",
  "invalid_input",
  "applied",
  "added",
  "applicant_link",
  "reason",
]);

function questionnaire(overrides: Partial<Extract<CandidateStep, { kind: "questionnaire" }>> = {}): Extract<CandidateStep, { kind: "questionnaire" }> {
  return {
    id: uuidv7(),
    kind: "questionnaire",
    title: "Ministry questionnaire",
    instructions: "Take your time.",
    openOnApply: false,
    questions: [
      { id: uuidv7(), label: Q_TEXT.short, help: "", required: true, long: false },
      { id: uuidv7(), label: Q_TEXT.longOpt, help: "Optional", required: false, long: true },
      { id: uuidv7(), label: Q_TEXT.longReq, help: "", required: true, long: true },
    ],
    ...overrides,
  };
}

const video = (): CandidateStep => ({ id: uuidv7(), kind: "intro_video", title: "Intro video", instructions: "", openOnApply: false });
const assessments = (): CandidateStep => ({ id: uuidv7(), kind: "assessments", title: "Assessments", instructions: "", openOnApply: false });

function formQuestions(): FormQuestion[] {
  return [
    { id: uuidv7(), label: FORM_TEXT.req, help: "", required: true },
    { id: uuidv7(), label: FORM_TEXT.opt, help: "", required: false },
  ];
}

async function apply(roleId: string, extra: Record<string, string> = {}, who = SAM, ip = "203.0.113.7") {
  const form = new FormData();
  for (const [k, v] of Object.entries({ ...APPLY_CONTACT, ...splitName(who.name), email: who.email, ...extra })) form.set(k, v);
  form.set("resume", new File([PDF as Uint8Array<ArrayBuffer>], "resume.pdf"));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply/send`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        "cf-connecting-ip": ip,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: await response.json() };
}

async function postStep(stepId: string, body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  const response = await stepRoute(
    new Request(`${TEST_BASE_URL}/my/steps/${stepId}`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json", "content-length": String(new TextEncoder().encode(text).byteLength), ...headers },
      body: text,
    }),
    { params: Promise.resolve({ stepId }) },
  );
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
}

const answerKey = (q: { id: string }) => `q_${q.id}`;

describe("story 4.3: role steps and the questionnaire", () => {
  let tasks: AfterResponseTask[];
  let logs: MockInstance[];
  const tokens: string[] = [];

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    setFileStoreForTests(memoryFileStore());
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    tokens.length = 0;
  });

  afterEach(async () => {
    // E04-REQ-40: no answers, question text, token or email in logs or audit rows; no token in stored messages.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const messages = JSON.stringify(await getDb().select().from(message));
    for (const secret of [...Object.values(Q_TEXT), ...Object.values(ANSWERS).filter(Boolean), ...Object.values(FORM_TEXT), "Line one narwhal", "Hope Chapel", SAM.email, SAM.name]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    for (const t of tokens) {
      expect(printed).not.toContain(t);
      expect(audit).not.toContain(t);
      expect(messages).not.toContain(t);
    }
    // AD-15: ids, enum values and counts only (a form answer's field name is `q_<question id>`).
    const ours = /^(candidate_step\.|role\.steps_changed$|application\.(applied|viewed)$|intake\.refused$|applicant_link\.issued$|applicant_page\.viewed$)/;
    for (const event of (await auditEvents()).filter((e) => ours.test(e.action))) {
      const details = JSON.parse(JSON.stringify(event.details).replace(/"q_([0-9a-f-]{36})"/g, '"$1"')) as Record<string, unknown>;
      expect(nonIdDetails(details, ENUMS), event.action).toEqual([]);
    }
    for (const l of logs) l.mockRestore();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });

  async function runTasks() {
    const pending = tasks.splice(0);
    for (const t of pending) await t();
  }

  async function lastToken(to = SAM.email): Promise<string> {
    const found = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
    for (const t of found) if (!tokens.includes(t)) tokens.push(t);
    const token = found.at(-1);
    if (!token) throw new Error("no link emailed");
    return token;
  }

  async function people() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const interviewer = actorFor(await addUser({ email: "iv@example.org", name: "Ivo Interviewer", appRole: "interviewer" }));
    return { hm, interviewer };
  }

  /** An Open, listed role with the given steps and form questions, and Sam's application. */
  async function setup(opts: { steps?: CandidateStep[]; form?: FormQuestion[]; answers?: Record<string, string> } = {}) {
    const { hm, interviewer } = await people();
    const role = await openRole(hm, "Youth Pastor");
    expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    const steps = opts.steps ?? [questionnaire(), video(), assessments()];
    const form = opts.form ?? [];
    const saved = await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: form });
    expect(saved.ok).toBe(true);
    expect(await apply(role.id, opts.answers ?? {})).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    const [app] = await getDb().select().from(application).where(eq(application.roleId, role.id));
    return { hm, interviewer, role, steps, form, applicationId: app.id };
  }

  async function sendAndOpen(hm: Parameters<typeof sendStep>[0], applicationId: string, stepId: string) {
    const sent = await sendStep(hm, applicationId, stepId);
    expect(sent.ok).toBe(true);
    await runTasks();
    return lastToken();
  }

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
