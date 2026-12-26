// Takes what the applicant sends for a step.

import { and, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { NotPermittedError } from "@/data/core/errors";
import type { Tx } from "@/data/platform/db";
import { checkAnswers, checkIntroVideo } from "./answers";
import { recordResultsTx, supersedeStepResultsTx } from "./assessment-results";
import { type AssessmentKey } from "./assessments";
import { type CheckedAssessment } from "./assessment-form";
import { attachDocumentTx, type StoredFile } from "./documents";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";
import { stepsOf, type StepKind, type StepQuestion } from "./setup-definition";
import { ownApplicationTx, stepIdSchema, stepRowTx } from "./step-rows";

export type StepSubmitted = {
  candidateStepId: string;
  stepId: string;
  submissionId: string;
  kind: StepKind;
  /** Questionnaire: answers given and questions asked. */
  answerCount: number;
  questionCount: number;
  /** Assessments: results recorded and result files attached. */
  assessmentCount: number;
  fileCount: number;
  /** Documents attached (for text extraction after the response). */
  documentIds: string[];
};

/** Applicant refusals (`candidate_step.submitted` refused, details.rule). */
export const stepRefusals = ["unknown_step", "step_not_answerable", "step_not_sent", "step_completed", "application_closed"] as const;

/** A result file already checked and stored, to attach in the step's transaction. */
export type StoredResultFile = StoredFile & { assessment: AssessmentKey };

/** What the applicant sends for a step, by kind (the route reads it; the assessments are already checked). */
export type StepInput =
  | { kind: "questionnaire"; answers: Record<string, unknown> }
  | { kind: "intro_video"; url: unknown; note: unknown }
  | { kind: "assessments"; results: CheckedAssessment[]; files: StoredResultFile[] };

export const NOTHING_RECORDED = "Fill in at least one assessment, or add a result file or notes.";

/**
 * E04-REQ-29, 31, 33, 34 (D9, INV-8): the applicant submits a step for the
 * application their link opens. Refuses (NotPermittedError) a step not in
 * that application's version (`unknown_step`), one whose kind is not what was
 * sent (`step_not_answerable`), not sent (`step_not_sent`), already completed
 * (`step_completed`) or on a closed application (`application_closed`).
 * Invalid content throws HiringInputError with field messages. On success the
 * step is `completed`, the submission stored (a questionnaire with each
 * question's label; an intro video's link and note; an assessments step's
 * result ids, the results in `assessment_result` with source `step` and their
 * files attached as documents), and history `step_submitted` written (no user).
 */
export async function submitStepTx(tx: Tx, applicationId: string, stepId: string, input: StepInput, now: Date = new Date()): Promise<StepSubmitted | null> {
  const app = await ownApplicationTx(tx, applicationId, { lock: true });
  if (!app) return null;
  const step = stepIdSchema.safeParse(stepId).success ? stepsOf(app.definition).find((s) => s.id === stepId) : undefined;
  if (!step) throw new NotPermittedError("unknown_step", "This step isn't part of your application.");
  if (step.kind !== input.kind) throw new NotPermittedError("step_not_answerable", "This step is answered with a different form. Reload the page.");
  if (app.outcome) throw new NotPermittedError("application_closed", "This application is closed.");
  const row = await stepRowTx(tx, applicationId, stepId);
  if (!row) throw new NotPermittedError("step_not_sent", "This step isn't ready for you yet.");
  if (row.status === "completed") {
    const [staff] = await tx
      .select({ id: schema.stepSubmission.id })
      .from(schema.stepSubmission)
      .where(and(eq(schema.stepSubmission.candidateStepId, row.id), isNull(schema.stepSubmission.supersededAt), sql`${schema.stepSubmission.addedBy} is not null`));
    throw new NotPermittedError("step_completed", staff ? "This step is already done." : "You already sent this step.");
  }

  const base = { candidateStepId: row.id, stepId, kind: step.kind, answerCount: 0, questionCount: 0, assessmentCount: 0, fileCount: 0, documentIds: [] as string[] };
  let content: schema.StepSubmissionContent;
  let counts: Partial<StepSubmitted> = {};
  if (step.kind === "questionnaire" && input.kind === "questionnaire") {
    const checked = checkAnswers<StepQuestion>(step.questions, input.answers);
    if (!checked.ok) throw new HiringInputError("invalid_input", "Answer the highlighted questions.", checked.fields);
    content = { kind: "questionnaire", answers: checked.answers.map((a) => ({ questionId: a.id, label: a.label, long: a.long, answer: a.answer })) };
    counts = { answerCount: checked.answers.filter((a) => a.answer !== "").length, questionCount: step.questions.length };
  } else if (input.kind === "intro_video") {
    const checked = checkIntroVideo(input.url, input.note);
    if (!checked.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", checked.fields);
    content = { kind: "intro_video", url: checked.url, note: checked.note };
  } else if (input.kind === "assessments") {
    if (input.results.length === 0) throw new HiringInputError("invalid_input", NOTHING_RECORDED);
    // After Ask again, results from the earlier submission don't stay live when an assessment is left out.
    await supersedeStepResultsTx(tx, applicationId, now);
    const documentIds = await attachResultFilesTx(tx, applicationId, input.files);
    const recorded = await recordResultsTx(
      tx,
      applicationId,
      input.results.map((r) => ({ ...r, documentId: documentIds.get(r.assessment) ?? null })),
      "step",
      null,
      now,
    );
    content = { kind: "assessments", resultIds: recorded.map((r) => r.resultId) };
    counts = { assessmentCount: recorded.length, fileCount: documentIds.size, documentIds: [...documentIds.values()] };
  } else {
    throw new NotPermittedError("step_not_answerable", "This step is answered with a different form. Reload the page.");
  }

  const submissionId = uuidv7();
  await tx.insert(schema.stepSubmission).values({ id: submissionId, candidateStepId: row.id, applicationId, content, submittedAt: now, supersededAt: null });
  await tx.update(schema.candidateStep).set({ status: "completed", completedAt: now }).where(eq(schema.candidateStep.id, row.id));
  await appendHistoryTx(tx, { applicationId, actorUserId: null, kind: "step_submitted", toValue: stepId, subjectId: row.id });
  return { ...base, ...counts, submissionId };
}

/** E04-REQ-34: attaches each stored result file as a document of the application (no uploader). Returns the document id per assessment. */
export async function attachResultFilesTx(tx: Tx, applicationId: string, files: StoredResultFile[]): Promise<Map<AssessmentKey, string>> {
  const out = new Map<AssessmentKey, string>();
  for (const { assessment, ...file } of files) {
    const attached = await attachDocumentTx(tx, { ...file, applicationId, actorUserId: null });
    if (!attached) throw new Error("steps: the application vanished");
    out.set(assessment, attached.documentId);
  }
  return out;
}

/** The kind of a step in the application's own version, or null when it isn't there (a read-only pre-check). */
export async function stepKindOfApplicationTx(tx: Tx, applicationId: string, stepId: string): Promise<StepKind | null> {
  if (!stepIdSchema.safeParse(stepId).success) return null;
  const app = await ownApplicationTx(tx, applicationId);
  return app ? (stepsOf(app.definition).find((s) => s.id === stepId)?.kind ?? null) : null;
}

/** E04-REQ-29, 31: the questionnaire form's submission (story 4.3's entry point). */
export function submitQuestionnaireTx(tx: Tx, applicationId: string, stepId: string, answers: Record<string, unknown>, now: Date = new Date()) {
  return submitStepTx(tx, applicationId, stepId, { kind: "questionnaire", answers }, now);
}
