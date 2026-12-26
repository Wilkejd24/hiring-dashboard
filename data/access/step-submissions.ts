// The applicant sends a step from their own page.

import { isHiringInputError } from "@/data/hiring/errors";
import {
  NOTHING_RECORDED,
  stepKindOfApplicationTx,
  submitStepTx,
  type StepInput,
  type StepSubmitted,
  type StoredResultFile,
} from "@/data/hiring/step-submit";
import { checkResultFile } from "@/data/core/document-types";
import { findLinkTx, hashToken, isTokenShaped, linkState } from "@/data/hiring/applicant-links";
import { assessmentFileField, assessmentKeys, type AssessmentKey } from "@/data/hiring/assessments";
import { checkAssessments } from "@/data/hiring/assessment-form";
import { getDb } from "@/data/platform/db";
import { asStoredFile, deleteStored, storeUploads, type CheckedUpload } from "./stored-files";
import { withApplicantAccess } from "./applicant";

export type StepSubmitAnswer = {
  status: 200 | 400 | 403 | 409 | 503;
  body: { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
};

export const LINK_STOPPED = "Your link has stopped working. Ask for a new one by email.";

type SubmitContext = { ip: string | null; now?: Date };

const linkRequired = (): StepSubmitAnswer => ({ status: 403, body: { ok: false, error: { code: "link_required", message: LINK_STOPPED } } });
const inputRefused = (error: { code: string; message: string; fields?: Record<string, string> }): StepSubmitAnswer => ({
  status: 400,
  body: { ok: false, error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } },
});

/**
 * E04-REQ-29, 31, 33, 34, INV-8: the applicant submits a step on their own
 * page. The application comes from the link only; the step id is looked up in
 * that application's own version. 200 when stored (event
 * `candidate_step.submitted` with the kind and counts); 400 with field
 * messages for invalid content; 403 when the link no longer works; 409 when
 * a rule refuses (unknown step, other kind, not sent, already sent, closed:
 * recorded as refused with the rule, nothing stored).
 */
async function submitStep(token: string | null | undefined, stepId: string, input: StepInput, context: SubmitContext): Promise<StepSubmitAnswer & { documentIds: string[] }> {
  if (!token) return { ...linkRequired(), documentIds: [] };
  try {
    const result = await withApplicantAccess<StepSubmitted | null>(
      token,
      {
        action: "candidate_step.submitted",
        details: (r) => ({
          stepId: r.stepId,
          candidateStepId: r.candidateStepId,
          submissionId: r.submissionId,
          kind: r.kind,
          ...(r.kind === "questionnaire" ? { answerCount: r.answerCount, questionCount: r.questionCount } : {}),
          ...(r.kind === "assessments" ? { assessmentCount: r.assessmentCount, fileCount: r.fileCount } : {}),
        }),
      },
      (tx, a) => submitStepTx(tx, a.applicationId, stepId, input, context.now),
      context,
    );
    if (result.ok) return result.value ? { status: 200, body: { ok: true }, documentIds: result.value.documentIds } : { ...linkRequired(), documentIds: [] };
    if (result.denied) return { status: 409, body: { ok: false, error: { code: result.rule, message: result.denied.message } }, documentIds: [] };
    return { status: 403, body: { ok: false, error: { code: "link_refused", message: LINK_STOPPED } }, documentIds: [] };
  } catch (error) {
    if (isHiringInputError(error)) return { ...inputRefused(error), documentIds: [] };
    throw error;
  }
}

/** E04-REQ-29, 31: a questionnaire's answers (`{q_<id>: text}`). */
export async function submitQuestionnaire(
  token: string | null | undefined,
  stepId: string,
  answers: Record<string, unknown>,
  context: SubmitContext,
): Promise<StepSubmitAnswer> {
  const { status, body } = await submitStep(token, stepId, { kind: "questionnaire", answers }, context);
  return { status, body };
}

/** E04-REQ-33 (D10): an intro video: one `https` link and an optional note. Nothing is fetched. */
export async function submitIntroVideo(
  token: string | null | undefined,
  stepId: string,
  video: { url: unknown; note: unknown },
  context: SubmitContext,
): Promise<StepSubmitAnswer> {
  const { status, body } = await submitStep(token, stepId, { kind: "intro_video", url: video.url, note: video.note }, context);
  return { status, body };
}

export const STEP_STORAGE_FAILED = "We couldn't save your files. Nothing was sent. Try again in a few minutes.";

/** The assessments step's own log events for storing and cleaning up result files (E04-REQ-38, 40: no applicant data). */
export const STEP_FILE_EVENTS = { storeFailed: "candidate_step.store_failed", deleteFailed: "candidate_step.orphan_delete_failed" } as const;

/**
 * E04-REQ-34: an assessments step: any of the five assessments
 * (`a_<key>_<field>`), each with an optional result file (PDF, JPEG or PNG,
 * up to 10 MB) and notes; at least one must be filled in. Fields and files
 * are checked only once a read-only check finds a working link and this
 * application's assessments step (otherwise the gate refuses and records);
 * files are then stored, attached as documents in the step's transaction,
 * and deleted again whenever it does not keep them. Returns the documents saved,
 * for text extraction after the response.
 */
export async function submitAssessmentsStep(
  token: string | null | undefined,
  stepId: string,
  posted: { fields: Record<string, string>; files: Partial<Record<AssessmentKey, File>> },
  context: SubmitContext,
): Promise<StepSubmitAnswer & { documentIds: string[] }> {
  if (!token) return { ...linkRequired(), documentIds: [] };
  const now = context.now ?? new Date();
  // Read-only first: a dead link, or a step that isn't this application's assessments step, goes to the gate
  // with nothing (refused and recorded there) before any field is checked or any file stored.
  const kind = isTokenShaped(token)
    ? await getDb().transaction(async (tx) => {
        const link = await findLinkTx(tx, await hashToken(token));
        return link && linkState(link, now) === "ok" ? await stepKindOfApplicationTx(tx, link.applicationId, stepId) : null;
      })
    : null;
  if (kind !== "assessments") return submitStep(token, stepId, { kind: "assessments", results: [], files: [] }, { ...context, now });

  const fields: Record<string, string> = {};
  const uploads: (CheckedUpload & { assessment: AssessmentKey })[] = [];
  const withFile = new Set<AssessmentKey>();
  for (const key of assessmentKeys) {
    const file = posted.files[key];
    // Only the browser's empty part for a file input left blank is skipped; a named empty file is refused.
    if (!file || (file.size === 0 && file.name === "")) continue;
    withFile.add(key);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkResultFile(file.name, bytes.byteLength, bytes);
    if (!check.ok) fields[assessmentFileField(key)] = check.message;
    else uploads.push({ assessment: key, fileName: check.fileName, mediaType: check.mediaType, bytes });
  }
  const checked = checkAssessments(posted.fields, withFile);
  if (!checked.ok) Object.assign(fields, checked.fields);
  if (Object.keys(fields).length > 0 || !checked.ok) return { ...inputRefused({ code: "invalid_input", message: "Check the highlighted fields.", fields }), documentIds: [] };
  if (checked.results.length === 0) return { ...inputRefused({ code: "invalid_input", message: NOTHING_RECORDED }), documentIds: [] };

  let files: StoredResultFile[] = [];
  let cleanUp = async () => {};
  if (uploads.length > 0) {
    const kept = await storeUploads(uploads, STEP_FILE_EVENTS);
    if (!kept) return { status: 503, body: { ok: false, error: { code: "storage_failed", message: STEP_STORAGE_FAILED } }, documentIds: [] };
    files = kept.stored.map((s) => ({ ...asStoredFile(s), assessment: s.upload.assessment }));
    cleanUp = () => deleteStored(kept.store, kept.stored.map((s) => s.storageKey), STEP_FILE_EVENTS.deleteFailed);
  }
  // The gate checks the link and the step again inside its transaction: either can change after the read above.
  try {
    const answer = await submitStep(token, stepId, { kind: "assessments", results: checked.results, files }, { ...context, now });
    if (answer.status !== 200) await cleanUp();
    return answer;
  } catch (error) {
    await cleanUp();
    throw error;
  }
}
