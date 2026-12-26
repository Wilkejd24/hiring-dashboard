// Lets staff record a step for a candidate who answered by email or on paper.

import { and, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { document } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { checkAnswers, checkIntroVideo } from "./answers";
import { attachDocumentTx, removeDocumentTx, type StoredFile } from "./documents";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";
import { stepsOf, type StepQuestion } from "./setup-definition";
import { type RecordableKind, ownApplicationTx, stepIdSchema, STEP_GONE, stepRowTx, laterStepsTx, isRecordable } from "./step-rows";

export type StaffStepInput =
  | { kind: "questionnaire"; answers: Record<string, unknown>; file: StoredFile | null; removeFile: boolean }
  | { kind: "intro_video"; url: unknown; note: unknown };

export type StaffStepRecorded = {
  applicationId: string;
  roleId: string;
  candidateStepId: string;
  stepId: string;
  submissionId: string;
  kind: RecordableKind;
  corrected: boolean;
  answerCount: number;
  questionCount: number;
  /** The newly attached file, for text extraction after the response. */
  documentId: string | null;
};

export const STEP_DONE_BY_CANDIDATE = "The candidate already sent this step, so it can't be changed here. Use Ask again to have it answered again.";
export const STEP_CHANGED = "Someone else changed this step. Reload the page and try again.";
export const NOTHING_ANSWERED = "Type at least one answer, or attach the completed questionnaire.";
export const NOT_RECORDABLE = "This step can't be filled in here. Reload the page.";

/**
 * Staff record a questionnaire or intro video for a candidate who answered by
 * email or on paper. Sends nothing. The step may never have been sent, and may
 * be one added to the role after the candidate was entered. What the candidate
 * sent is never replaced: a completed step is changed only when its live
 * submission was added by staff and is the one named by `corrects`. The new
 * submission supersedes it (kept under earlier answers). Required questions may
 * be left blank. History `step_submitted` with the staff member
 * (`from_value` "corrected" for a correction). Null when the application is
 * unknown.
 */
export async function staffRecordStepTx(
  tx: Tx,
  applicationId: string,
  stepId: string,
  actorUserId: string,
  input: StaffStepInput,
  corrects: string | null,
  now: Date = new Date(),
): Promise<StaffStepRecorded | null> {
  const app = await ownApplicationTx(tx, applicationId, { lock: true });
  if (!app) return null;
  if (!stepIdSchema.safeParse(stepId).success) throw new HiringInputError("unknown_step", STEP_GONE);
  const row = await stepRowTx(tx, applicationId, stepId);
  let step = stepsOf(app.definition).find((s) => s.id === stepId);
  if (!step) {
    const later = await laterStepsTx(tx, app, row ? [stepId] : []);
    step = [...later.recorded, ...later.open].find((s) => s.id === stepId);
  }
  if (!step) throw new HiringInputError("unknown_step", STEP_GONE);
  if (step.kind !== input.kind || !isRecordable(step.kind)) throw new HiringInputError("step_not_answerable", NOT_RECORDABLE);

  const [live] = row
    ? await tx
        .select()
        .from(schema.stepSubmission)
        .where(and(eq(schema.stepSubmission.candidateStepId, row.id), isNull(schema.stepSubmission.supersededAt)))
    : [];
  if (corrects === null) {
    if (row?.status === "completed") throw new HiringInputError("step_completed", live?.addedBy ? STEP_CHANGED : STEP_DONE_BY_CANDIDATE);
  } else {
    if (!live || live.id !== corrects) throw new HiringInputError("step_changed", STEP_CHANGED);
    if (!live.addedBy) throw new HiringInputError("step_completed", STEP_DONE_BY_CANDIDATE);
  }

  let content: schema.StepSubmissionContent;
  let documentId: string | null = null;
  let newDocumentId: string | null = null;
  let dropDocumentId: string | null = null;
  let answerCount = 0;
  let questionCount = 0;
  if (step.kind === "questionnaire" && input.kind === "questionnaire") {
    const questions = withEarlierQuestions(step.questions, live?.content.kind === "questionnaire" ? live.content.answers : []);
    // Staff copy what they were sent: a required question may be blank. Length limits still apply.
    const checked = checkAnswers<StepQuestion>(questions.map((q) => ({ ...q, required: false })), input.answers);
    if (!checked.ok) throw new HiringInputError("invalid_input", "Check the highlighted answers.", checked.fields);
    const kept = live?.documentId && !input.file && !input.removeFile ? await currentDocumentTx(tx, live.documentId) : null;
    if (live?.documentId && (input.file || input.removeFile)) dropDocumentId = live.documentId;
    answerCount = checked.answers.filter((a) => a.answer !== "").length;
    questionCount = questions.length;
    if (answerCount === 0 && !input.file && !kept) throw new HiringInputError("invalid_input", NOTHING_ANSWERED);
    if (input.file) {
      const attached = await attachDocumentTx(tx, { ...input.file, applicationId, actorUserId });
      if (!attached) throw new Error("steps: the application vanished");
      newDocumentId = attached.documentId;
    }
    documentId = newDocumentId ?? kept;
    content = {
      kind: "questionnaire",
      // With the file only, no blank answers are listed.
      answers: answerCount === 0 ? [] : checked.answers.map((a, i) => ({ questionId: a.id, label: a.label, long: a.long, answer: a.answer, ...(questions[i].required && a.answer === "" ? { requiredBlank: true } : {}) })),
    };
  } else if (input.kind === "intro_video") {
    const checked = checkIntroVideo(input.url, input.note);
    if (!checked.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", checked.fields);
    content = { kind: "intro_video", url: checked.url, note: checked.note };
  } else {
    throw new HiringInputError("step_not_answerable", NOT_RECORDABLE);
  }
  // The file a correction replaces or takes off goes the way Remove does.
  if (dropDocumentId) await removeDocumentTx(tx, dropDocumentId, actorUserId);

  let candidateStepId: string;
  if (!row) {
    candidateStepId = uuidv7();
    await tx.insert(schema.candidateStep).values({ id: candidateStepId, applicationId, stepId, kind: step.kind, status: "completed", sentAt: null, sentBy: null, completedAt: now });
  } else {
    candidateStepId = row.id;
    if (row.status !== "completed") await tx.update(schema.candidateStep).set({ status: "completed", completedAt: now }).where(eq(schema.candidateStep.id, row.id));
  }
  if (live) await tx.update(schema.stepSubmission).set({ supersededAt: now }).where(eq(schema.stepSubmission.id, live.id));
  const submissionId = uuidv7();
  await tx
    .insert(schema.stepSubmission)
    .values({ id: submissionId, candidateStepId, applicationId, content, submittedAt: now, supersededAt: null, addedBy: actorUserId, documentId });
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "step_submitted", fromValue: corrects ? "corrected" : null, toValue: stepId, subjectId: candidateStepId });
  return { applicationId, roleId: app.roleId, candidateStepId, stepId, submissionId, kind: step.kind, corrected: corrects !== null, answerCount, questionCount, documentId: newDocumentId };
}

/** A correction also covers what was answered before under a question the role has since taken out. */
function withEarlierQuestions(questions: readonly StepQuestion[], answers: readonly schema.QuestionnaireAnswer[]): StepQuestion[] {
  const have = new Set(questions.map((q) => q.id));
  const earlier = answers.filter((a) => a.answer !== "" && !have.has(a.questionId));
  return [...questions, ...earlier.map((a) => ({ id: a.questionId, label: a.label, help: "", required: false, long: a.long }))];
}

/** `documentId` while it is still on the profile, else null. */
async function currentDocumentTx(tx: Tx, documentId: string): Promise<string | null> {
  const [row] = await tx.select({ id: document.id }).from(document).where(and(eq(document.id, documentId), isNull(document.removedAt)));
  return row?.id ?? null;
}
