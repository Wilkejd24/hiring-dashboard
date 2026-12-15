import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { NotPermittedError } from "@/src/core/errors";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { ANSWER_REQUIRED, answerField, checkAnswers } from "./answers";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { saveSetupTx, type SetupSave } from "./roles";
import * as schema from "./schema";
import {
  candidateStepsSchema,
  formQuestionsOf,
  formQuestionsSchema,
  isAnswerable,
  stepsOf,
  uniqueStepIds,
  type CandidateStep,
  type SetupDefinition,
  type StepKind,
  type StepQuestion,
} from "./setup-definition";

/**
 * Candidate steps and the role's own form questions (E04-REQ-22..32, 36, 37,
 * AD-E4-6, AD-E4-7). Each operation takes an open transaction and checks no
 * permission: `src/access/steps.ts` reaches them through the staff gate
 * (`withAccess`) or the applicant gate (`withApplicantAccess`), and
 * `src/access/public.ts` through the public intake. A step's state lives in
 * `candidate_step`; a step with no row is "Not sent". Steps always come from
 * the application's own setup version (AD-5).
 */

export const stepIdSchema = z.uuid();

export { ANSWER_REQUIRED, answerField, checkAnswers };

/** E04-REQ-22..24: what the Steps editor posts. */
export const stepsInputSchema = z
  .strictObject({
    formQuestions: formQuestionsSchema.default([]),
    candidateSteps: candidateStepsSchema.default([]),
    /** The setup version the editor loaded: a save is refused (`stale_setup`) once another save made a newer one. */
    version: z.number().int().min(1).optional(),
  })
  .superRefine((input, ctx) => uniqueStepIds(input, ctx));
export type StepsInput = z.infer<typeof stepsInputSchema>;

export type StepsSave = SetupSave & { stepCount: number; formQuestionCount: number };

/**
 * E04-REQ-22..24, 26 (AD-E4-6): saves the role's candidate steps and form
 * questions onto the current definition (stages untouched). Draft edits
 * version 1; past Draft a change makes the next version. Null when unknown.
 */
export async function saveStepsTx(tx: Tx, roleId: string, actorUserId: string, input: StepsInput): Promise<StepsSave | null> {
  const save = await saveSetupTx(tx, roleId, actorUserId, (current) => ({
    ...current,
    formQuestions: input.formQuestions,
    candidateSteps: input.candidateSteps,
  }), { expectedVersion: input.version });
  if (!save) return null;
  return { ...save, stepCount: stepsOf(save.definition).length, formQuestionCount: formQuestionsOf(save.definition).length };
}

/** An application with its own setup version's definition (locked with `lock`). */
async function ownApplicationTx(tx: Tx, applicationId: string, opts: { lock?: boolean } = {}) {
  if (!stepIdSchema.safeParse(applicationId).success) return null;
  const query = tx
    .select({
      id: schema.application.id,
      roleId: schema.application.roleId,
      roleTitle: schema.role.title,
      outcome: schema.application.outcome,
      setupVersionId: schema.application.setupVersionId,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(schema.roleSetupVersion, eq(schema.roleSetupVersion.id, schema.application.setupVersionId))
    .where(eq(schema.application.id, applicationId));
  const [row] = opts.lock ? await query.for("update", { of: schema.application }) : await query;
  return row ?? null;
}

async function stepRowTx(tx: Tx, applicationId: string, stepId: string) {
  const [row] = await tx
    .select()
    .from(schema.candidateStep)
    .where(and(eq(schema.candidateStep.applicationId, applicationId), eq(schema.candidateStep.stepId, stepId)))
    .for("update");
  return row ?? null;
}

/**
 * E04-REQ-27 (D1): in the intake transaction, every "open right after
 * applying" step the applicant can answer now gets a `sent` row. Returns the
 * titles of the steps opened, in order (the caller emails the link once).
 */
export async function openOnApplyTx(tx: Tx, applicationId: string, definition: SetupDefinition, now: Date = new Date()): Promise<string[]> {
  const open = stepsOf(definition).filter((s) => s.openOnApply && isAnswerable(s.kind));
  if (open.length === 0) return [];
  await tx.insert(schema.candidateStep).values(
    open.map((s) => ({ id: uuidv7(), applicationId, stepId: s.id, kind: s.kind, status: "sent" as const, sentAt: now, sentBy: null, completedAt: null })),
  );
  return open.map((s) => s.title);
}

/**
 * E04-REQ-24: in the intake transaction, checks the answers against the
 * application's own version and stores them with each label. Throws
 * HiringInputError `invalid_input` with field messages (the version changed
 * between the check and the save). Returns how many questions were asked.
 */
export async function saveFormAnswersTx(tx: Tx, applicationId: string, definition: SetupDefinition, answers: Record<string, unknown>, now: Date = new Date()): Promise<number> {
  const questions = formQuestionsOf(definition);
  if (questions.length === 0) return 0;
  const checked = checkAnswers(questions, answers);
  if (!checked.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", checked.fields);
  await tx.insert(schema.applicationFormAnswer).values({
    applicationId,
    content: checked.answers.map((a) => ({ questionId: a.id, label: a.label, answer: a.answer })),
    createdAt: now,
  });
  return questions.length;
}

/** The form answers given with an application, or null when none were asked. */
export async function formAnswersTx(tx: Tx, applicationId: string): Promise<schema.FormAnswer[] | null> {
  const [row] = await tx.select({ content: schema.applicationFormAnswer.content }).from(schema.applicationFormAnswer).where(eq(schema.applicationFormAnswer.applicationId, applicationId));
  return row?.content ?? null;
}

export type StepChange = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  candidateStepId: string;
  stepId: string;
  stepTitle: string;
  kind: StepKind;
  /** Send: the step was already sent and is sent again. */
  resent: boolean;
  /** Ask again: how many submissions were superseded. */
  supersededCount: number;
};

const CLOSED_MESSAGE = "This application is closed, so its steps can't be sent.";
const STEP_GONE = "This step isn't in the candidate's setup version. Reload the page.";

async function sendableStepTx(tx: Tx, applicationId: string, stepId: string) {
  const app = await ownApplicationTx(tx, applicationId, { lock: true });
  if (!app) return null;
  if (app.outcome) throw new HiringInputError("application_closed", CLOSED_MESSAGE);
  const step = stepIdSchema.safeParse(stepId).success ? stepsOf(app.definition).find((s) => s.id === stepId) : undefined;
  if (!step) throw new HiringInputError("unknown_step", STEP_GONE);
  if (!isAnswerable(step.kind)) throw new HiringInputError("step_not_sendable", "This kind of step can't be sent yet.");
  return { app, step };
}

/**
 * E04-REQ-28: makes a step To do for the applicant (`sent`), or sends a
 * step already sent again (new `sent_at`). A completed step is refused: the
 * hiring manager asks again instead. Writes history `step_sent`. Null when
 * the application is unknown. The caller emails the applicant in the same
 * transaction.
 */
export async function sendStepTx(tx: Tx, applicationId: string, stepId: string, actorUserId: string, now: Date = new Date()): Promise<StepChange | null> {
  const found = await sendableStepTx(tx, applicationId, stepId);
  if (!found) return null;
  const { app, step } = found;
  const existing = await stepRowTx(tx, applicationId, stepId);
  if (existing?.status === "completed") {
    throw new HiringInputError("step_completed", "This step is already done. Use Ask again to have it answered again.");
  }
  let candidateStepId: string;
  if (existing) {
    candidateStepId = existing.id;
    await tx.update(schema.candidateStep).set({ sentAt: now, sentBy: actorUserId }).where(eq(schema.candidateStep.id, existing.id));
  } else {
    candidateStepId = uuidv7();
    await tx.insert(schema.candidateStep).values({ id: candidateStepId, applicationId, stepId, kind: step.kind, status: "sent", sentAt: now, sentBy: actorUserId, completedAt: null });
  }
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "step_sent", toValue: stepId, subjectId: candidateStepId });
  return { applicationId, roleId: app.roleId, roleTitle: app.roleTitle, candidateStepId, stepId, stepTitle: step.title, kind: step.kind, resent: Boolean(existing), supersededCount: 0 };
}

/**
 * E04-REQ-32 (D9): "Ask again" on a completed step: its live submission is
 * superseded (kept, still shown on the profile), the step is `sent` again and
 * history `step_reopened` is written. Refuses a step that is not completed.
 */
export async function reopenStepTx(tx: Tx, applicationId: string, stepId: string, actorUserId: string, now: Date = new Date()): Promise<StepChange | null> {
  const found = await sendableStepTx(tx, applicationId, stepId);
  if (!found) return null;
  const { app, step } = found;
  const existing = await stepRowTx(tx, applicationId, stepId);
  if (existing?.status !== "completed") throw new HiringInputError("step_not_completed", "This step isn't done yet, so there is nothing to ask again.");
  const superseded = await tx
    .update(schema.stepSubmission)
    .set({ supersededAt: now })
    .where(and(eq(schema.stepSubmission.candidateStepId, existing.id), isNull(schema.stepSubmission.supersededAt)))
    .returning({ id: schema.stepSubmission.id });
  await tx
    .update(schema.candidateStep)
    .set({ status: "sent", sentAt: now, sentBy: actorUserId, completedAt: null })
    .where(eq(schema.candidateStep.id, existing.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "step_reopened", toValue: stepId, subjectId: existing.id });
  return {
    applicationId,
    roleId: app.roleId,
    roleTitle: app.roleTitle,
    candidateStepId: existing.id,
    stepId,
    stepTitle: step.title,
    kind: step.kind,
    resent: false,
    supersededCount: superseded.length,
  };
}

export type StepSubmitted = { candidateStepId: string; stepId: string; submissionId: string; answerCount: number; questionCount: number };

/** Applicant refusals (`candidate_step.submitted` refused, details.rule). */
export const stepRefusals = ["unknown_step", "step_not_answerable", "step_not_sent", "step_completed", "application_closed"] as const;

/**
 * E04-REQ-29, 31 (D9, INV-8): the applicant submits a questionnaire for the
 * application their link opens. Refuses (NotPermittedError) a step not in
 * that application's version (`unknown_step`), of a kind not answerable here
 * yet (`step_not_answerable`), not sent (`step_not_sent`),
 * already completed (`step_completed`) or on a closed application
 * (`application_closed`). Missing required answers or answers too long throw
 * HiringInputError with field messages. On success the step is `completed`,
 * the submission stored with each question's label, and history
 * `step_submitted` written (no user).
 */
export async function submitQuestionnaireTx(
  tx: Tx,
  applicationId: string,
  stepId: string,
  answers: Record<string, unknown>,
  now: Date = new Date(),
): Promise<StepSubmitted | null> {
  const app = await ownApplicationTx(tx, applicationId, { lock: true });
  if (!app) return null;
  const step = stepIdSchema.safeParse(stepId).success ? stepsOf(app.definition).find((s) => s.id === stepId) : undefined;
  if (!step) throw new NotPermittedError("unknown_step", "This step isn't part of your application.");
  if (step.kind !== "questionnaire") throw new NotPermittedError("step_not_answerable", "This step can't be answered here yet.");
  if (app.outcome) throw new NotPermittedError("application_closed", "This application is closed.");
  const row = await stepRowTx(tx, applicationId, stepId);
  if (!row) throw new NotPermittedError("step_not_sent", "This step isn't ready for you yet.");
  if (row.status === "completed") throw new NotPermittedError("step_completed", "You already sent this step.");
  const checked = checkAnswers<StepQuestion>(step.questions, answers);
  if (!checked.ok) throw new HiringInputError("invalid_input", "Answer the highlighted questions.", checked.fields);
  const submissionId = uuidv7();
  await tx.insert(schema.stepSubmission).values({
    id: submissionId,
    candidateStepId: row.id,
    applicationId,
    content: { kind: "questionnaire", answers: checked.answers.map((a) => ({ questionId: a.id, label: a.label, long: a.long, answer: a.answer })) },
    submittedAt: now,
    supersededAt: null,
  });
  await tx.update(schema.candidateStep).set({ status: "completed", completedAt: now }).where(eq(schema.candidateStep.id, row.id));
  await appendHistoryTx(tx, { applicationId, actorUserId: null, kind: "step_submitted", toValue: stepId, subjectId: row.id });
  return {
    candidateStepId: row.id,
    stepId,
    submissionId,
    answerCount: checked.answers.filter((a) => a.answer !== "").length,
    questionCount: step.questions.length,
  };
}

export type StepState = "not_sent" | "sent" | "completed";

export type SubmissionView = { id: string; submittedAt: Date; supersededAt: Date | null; answers: schema.QuestionnaireAnswer[] };

/** One step of an application as the profile shows it (E04-REQ-36). */
export type StepView = {
  step: CandidateStep;
  state: StepState;
  candidateStepId: string | null;
  sentAt: Date | null;
  /** Null when the step opened on apply. */
  sentByName: string | null;
  completedAt: Date | null;
  /** Every submission, newest first; superseded ones are kept (E04-REQ-32). */
  submissions: SubmissionView[];
};

/** E04-REQ-36: every step of the application's own version, in order, with its state and submissions. */
export async function stepsOfApplicationTx(tx: Tx, applicationId: string): Promise<StepView[]> {
  const app = await ownApplicationTx(tx, applicationId);
  if (!app) return [];
  const steps = stepsOf(app.definition);
  if (steps.length === 0) return [];
  const rows = await tx
    .select({
      id: schema.candidateStep.id,
      stepId: schema.candidateStep.stepId,
      status: schema.candidateStep.status,
      sentAt: schema.candidateStep.sentAt,
      sentByName: user.name,
      completedAt: schema.candidateStep.completedAt,
    })
    .from(schema.candidateStep)
    .leftJoin(user, eq(user.id, schema.candidateStep.sentBy))
    .where(eq(schema.candidateStep.applicationId, applicationId));
  const submissions = await tx
    .select()
    .from(schema.stepSubmission)
    .where(eq(schema.stepSubmission.applicationId, applicationId))
    .orderBy(desc(schema.stepSubmission.submittedAt), desc(schema.stepSubmission.id));
  return steps.map((step) => {
    const row = rows.find((r) => r.stepId === step.id);
    return {
      step,
      state: row?.status ?? "not_sent",
      candidateStepId: row?.id ?? null,
      sentAt: row?.sentAt ?? null,
      sentByName: row?.sentByName ?? null,
      completedAt: row?.completedAt ?? null,
      submissions: row
        ? submissions
            .filter((s) => s.candidateStepId === row.id)
            .map((s) => ({ id: s.id, submittedAt: s.submittedAt, supersededAt: s.supersededAt, answers: s.content.answers }))
        : [],
    };
  });
}

/**
 * E04-REQ-36: completed and total steps per application of a role ("2 of 3
 * steps"). Only steps an applicant can answer now count (story 4.4 adds the
 * other kinds).
 */
export async function stepCountsTx(tx: Tx, roleId: string): Promise<Record<string, { completed: number; total: number }>> {
  const apps = await tx
    .select({ id: schema.application.id, definition: schema.roleSetupVersion.definition })
    .from(schema.application)
    .innerJoin(schema.roleSetupVersion, eq(schema.roleSetupVersion.id, schema.application.setupVersionId))
    .where(eq(schema.application.roleId, roleId));
  const answerable = (d: SetupDefinition) => stepsOf(d).filter((s) => isAnswerable(s.kind)).length;
  const withSteps = apps.filter((a) => answerable(a.definition) > 0);
  if (withSteps.length === 0) return {};
  const done = await tx
    .select({ applicationId: schema.candidateStep.applicationId, n: sql<number>`count(*)::int` })
    .from(schema.candidateStep)
    .where(and(inArray(schema.candidateStep.applicationId, withSteps.map((a) => a.id)), eq(schema.candidateStep.status, "completed")))
    .groupBy(schema.candidateStep.applicationId);
  const completed = new Map(done.map((d) => [d.applicationId, d.n]));
  return Object.fromEntries(withSteps.map((a) => [a.id, { completed: completed.get(a.id) ?? 0, total: answerable(a.definition) }]));
}

/** How a step reads on the applicant's own page (E04-UJ-2). */
export type ApplicantStepState = "waiting" | "to_do" | "sent";

/** One step as the applicant sees it: never who sent it, never a superseded answer. */
export type ApplicantStep = {
  id: string;
  kind: StepKind;
  title: string;
  instructions: string;
  state: ApplicantStepState;
  /** A questionnaire's questions while it is To do. */
  questions: StepQuestion[];
  /** What they sent, while it is Sent. */
  answers: schema.QuestionnaireAnswer[];
  completedAt: Date | null;
};

/**
 * E04-REQ-20, 28..31: the application's steps for its own page, in order.
 * A step not sent, or of a kind not answerable yet, is "Waiting for the
 * church"; a sent one is To do; a completed one is Sent, with its live answers.
 */
export async function applicantStepsTx(tx: Tx, applicationId: string): Promise<ApplicantStep[]> {
  const views = await stepsOfApplicationTx(tx, applicationId);
  const app = await ownApplicationTx(tx, applicationId);
  const closed = Boolean(app?.outcome);
  return views.map((v) => {
    // A closed application can't be answered: a sent step waits rather than showing To do.
    const state: ApplicantStepState =
      !isAnswerable(v.step.kind) || v.state === "not_sent" || (v.state === "sent" && closed) ? "waiting" : v.state === "sent" ? "to_do" : "sent";
    const live = v.submissions.find((s) => s.supersededAt === null);
    return {
      id: v.step.id,
      kind: v.step.kind,
      title: v.step.title,
      instructions: v.step.instructions,
      state,
      questions: state === "to_do" && v.step.kind === "questionnaire" ? v.step.questions : [],
      answers: state === "sent" && live ? live.answers : [],
      completedAt: state === "sent" ? v.completedAt : null,
    };
  });
}

/** The steps a role's apply page lists before Submit (INV-4): title, kind and instructions only. */
export type PublicStep = { id: string; kind: StepKind; title: string; instructions: string };

export function publicStepsOf(definition: SetupDefinition): PublicStep[] {
  return stepsOf(definition).map((s) => ({ id: s.id, kind: s.kind, title: s.title, instructions: s.instructions }));
}

