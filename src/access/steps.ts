import { fail, ok, type ActionResult } from "@/src/core/result";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError, isHiringInputError } from "@/src/hiring/errors";
import { roleIdSchema } from "@/src/hiring/roles";
import {
  NOTHING_RECORDED,
  stepKindOfApplicationTx,
  submitStepTx,
  type StepInput,
  type StepSubmitted,
  type StoredResultFile,
} from "@/src/hiring/step-submit";
import { reopenStepTx, sendStepTx, type StepChange } from "@/src/hiring/step-sending";
import { saveStepsTx, stepsInputSchema, type StepsSave } from "@/src/hiring/step-setup";
import {
  staffRecordStepTx,
  type StaffStepInput,
  type StaffStepRecorded,
} from "@/src/hiring/step-staff-record";
import { checkDocumentFile, checkResultFile, type DocumentMediaType } from "@/src/core/document-types";
import { findLinkTx, hashToken, isTokenShaped, linkState } from "@/src/hiring/applicant-links";
import { assessmentFileField, assessmentKeys, type AssessmentKey } from "@/src/hiring/assessments"; import { checkAssessments } from "@/src/hiring/assessment-form";
import { getDb } from "@/src/platform/db";
import { CHURCH_NAME } from "@/src/comms/automatic-emails/fields"; import { renderAutoEmail } from "@/src/comms/automatic-emails/render";
import { automaticTemplateTx } from "@/src/comms/automatic-templates";
import { asStoredFile, deleteStored, storeUploads, type CheckedUpload } from "./stored-files";
import { canEmailLinks, emailLinkTx, sendAfterResponse, withApplicantAccess, type LinkEmail } from "./applicant";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { withAccess, type Actor, type Tx } from "./index";
import type { QueuedSystemMessage } from "./messages";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Candidate steps through the gates (E04-REQ-22..32, 36..40, AD-E4-1,
 * AD-E4-5, AD-E4-7, AD-E4-9). Staff: step setup needs `role.manage`;
 * sending a step and asking again need `candidate_step.manage` (hiring
 * manager, admin); interviewers read steps through `candidate.view` on the
 * profile. The applicant submits through `withApplicantAccess`, scoped to the
 * link's application (INV-8). Audit details hold ids, enum values and counts
 * only: never a question, an answer, a token or an email (AD-15, E04-REQ-40).
 */

export type { StepsSave };

/** The step email (AD-E4-5, plan Design Notes). */
export const STEP_EMAIL_SUBJECT = "A next step for your application";

export function stepEmailBody(roleTitle: string, stepTitle: string, url: string, template?: { subject: string; body: string } | null): string {
  return renderAutoEmail("step_sent", template, { role: roleTitle, step_title: stepTitle, church_name: CHURCH_NAME, applicant_link: url }).body;
}

export const NO_EMAIL_FOR_STEP = "This candidate has no email address, so the step can't be sent. Add one first.";
export const EMAIL_NOT_CONFIGURED = "The dashboard can't email links right now. Try again later.";

/** A Zod path as a field key: `candidateSteps.0.questions.2.label`. */
const pathKey = (path: PropertyKey[]) => path.map(String).join(".");

/**
 * E04-REQ-22..24, 26: saves the role's candidate steps and form questions
 * (the Steps editor), merged onto the current definition so the stages stay
 * as they are. Draft edits version 1; past Draft a change makes the next
 * version. Event `role.steps_changed` with the versions and counts.
 */
export async function saveSteps(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<StepsSave>> {
  const refused = await permissionFirst<StepsSave>(actor, "role.manage", "role.steps_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = stepsInputSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[pathKey(issue.path)] ??= issue.message;
    return fail("invalid_steps", parsed.error.issues[0]?.message ?? "Check the steps.", fields);
  }
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: StepsSave | null = null;
    const result = await withAccess<StepsSave | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.steps_changed",
        record: { type: "role", id: roleId },
        details: (r) => ({
          setupVersionId: r.version.id,
          fromVersion: r.previousVersion,
          toVersion: r.version.version,
          stepCount: r.stepCount,
          formQuestionCount: r.formQuestionCount,
        }),
      },
      async (tx, a) => {
        const save = await saveStepsTx(tx, roleId, a.userId, parsed.data);
        if (save && !save.changed) {
          unchanged = save;
          return null;
        }
        return save;
      },
    );
    if (result) return ok(result);
    return unchanged ? ok(unchanged) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

export type StepSent = StepChange & { messageId: string };

/** In the staff action's transaction: emails a fresh personal link for the step (AD-E4-5); no email address refuses the whole change. */
async function emailStepTx(tx: Tx, change: StepChange): Promise<{ linkId: string; queued: QueuedSystemMessage }> {
  const template = await automaticTemplateTx(tx, "step_sent");
  const email: LinkEmail = {
    kind: "step_sent",
    subject: renderAutoEmail("step_sent", template, { role: change.roleTitle, step_title: change.stepTitle, church_name: CHURCH_NAME }).subject,
    body: (url) => stepEmailBody(change.roleTitle, change.stepTitle, url, template),
    actor: "system",
  };
  const sent = await emailLinkTx(tx, { applicationId: change.applicationId, roleTitle: change.roleTitle }, "step_sent", email);
  if (!sent) throw new HiringInputError("no_email", NO_EMAIL_FOR_STEP);
  return sent;
}

async function stepAction(
  actor: Actor | null,
  action: "candidate_step.sent" | "candidate_step.reopened",
  applicationId: string,
  stepId: string,
  change: (tx: Tx, userId: string, now: Date) => Promise<StepChange | null>,
): Promise<ActionResult<StepSent>> {
  const refused = await permissionFirst<StepSent>(actor, "candidate_step.manage", action, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (!canEmailLinks()) return fail("email_unavailable", EMAIL_NOT_CONFIGURED);
  let queued: QueuedSystemMessage | null = null;
  try {
    const result = await withAccess<StepSent | null>(
      actor,
      {
        permission: "candidate_step.manage",
        action,
        record: { type: "application", id: applicationId },
        details: (r) => ({
          applicationId: r.applicationId,
          roleId: r.roleId,
          stepId: r.stepId,
          candidateStepId: r.candidateStepId,
          kind: r.kind,
          ...(action === "candidate_step.sent" ? { resent: r.resent } : { supersededCount: r.supersededCount }),
          messageId: r.messageId,
        }),
      },
      async (tx, a) => {
        const now = new Date();
        // Story 6.11: no steps are sent to an archived candidate.
        await assertNotArchivedTx(tx, applicationId);
        const done = await change(tx, a.userId, now);
        if (!done) return null;
        const sent = await emailStepTx(tx, done);
        queued = sent.queued;
        return { ...done, messageId: sent.queued.messageId };
      },
    );
    if (!result) return fail("not_found", APPLICATION_NOT_FOUND);
    // AD-E4-5: the email goes after the change and its record are committed.
    sendAfterResponse([queued]);
    return ok(result);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E04-REQ-28: sends a questionnaire step (or sends it again while it is To
 * do): the step is `sent`, history `step_sent`, and the applicant is emailed
 * a fresh personal link (kind `step_sent`, the token redacted in the stored
 * copy). No email address refuses with a message and changes nothing.
 * Event `candidate_step.sent`.
 */
export async function sendStep(actor: Actor | null, applicationId: string, stepId: string): Promise<ActionResult<StepSent>> {
  return stepAction(actor, "candidate_step.sent", applicationId, stepId, (tx, userId, now) => sendStepTx(tx, applicationId, stepId, userId, now));
}

/**
 * E04-REQ-32: "Ask again" on a completed step: the earlier submission is kept
 * (superseded), the step is To do again, history `step_reopened`, and the
 * applicant is emailed. Event `candidate_step.reopened`.
 */
export async function reopenStep(actor: Actor | null, applicationId: string, stepId: string): Promise<ActionResult<StepSent>> {
  return stepAction(actor, "candidate_step.reopened", applicationId, stepId, (tx, userId, now) => reopenStepTx(tx, applicationId, stepId, userId, now));
}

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

/** What staff post for a step: a questionnaire's answers and optional file, or a video link and note. */
export type StaffStepPost =
  | { kind: "questionnaire"; answers: Record<string, unknown>; file: { name: string; bytes: Uint8Array } | null; removeFile: boolean }
  | { kind: "intro_video"; url: unknown; note: unknown };

const QUESTIONNAIRE_TYPES: ReadonlySet<DocumentMediaType> = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
export const QUESTIONNAIRE_FILE_TYPE = "Attach the completed questionnaire as a PDF or Word file.";
export const STAFF_STORAGE_FAILED = "Couldn't save the file. Nothing was changed. Try again in a few minutes.";
const STAFF_FILE_EVENTS = { storeFailed: "candidate_step.store_failed", deleteFailed: "candidate_step.orphan_delete_failed" } as const;

export type StaffStepSaved = StaffStepRecorded;

/**
 * Records a questionnaire or intro video for a candidate (`candidate_step.manage`),
 * or corrects one staff added (`corrects`: its submission id). Nothing is sent
 * to the candidate. Event `candidate_step.recorded` (ids, kind and counts).
 */
export async function recordStepForCandidate(
  actor: Actor | null,
  applicationId: string,
  stepId: string,
  post: StaffStepPost,
  corrects: string | null = null,
): Promise<ActionResult<StaffStepSaved>> {
  const action = "candidate_step.recorded";
  const refused = await permissionFirst<StaffStepSaved>(actor, "candidate_step.manage", action, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (corrects !== null && !applicationIdSchema.safeParse(corrects).success) return fail("invalid_input", "Reload the page and try again.");

  let upload: CheckedUpload | null = null;
  if (post.kind === "questionnaire" && post.file) {
    const check = checkDocumentFile(post.file.name, post.file.bytes.byteLength, post.file.bytes);
    const message = !check.ok ? check.message : QUESTIONNAIRE_TYPES.has(check.mediaType) ? null : QUESTIONNAIRE_FILE_TYPE;
    if (!check.ok || message) return fail("file_refused", message!, { file: message! });
    upload = { fileName: check.fileName, mediaType: check.mediaType, bytes: post.file.bytes };
  }
  const kept = upload ? await storeUploads([upload], STAFF_FILE_EVENTS) : null;
  if (upload && !kept) return fail("storage_failed", STAFF_STORAGE_FAILED);
  const cleanUp = async () => {
    if (kept) await deleteStored(kept.store, kept.stored.map((s) => s.storageKey), STAFF_FILE_EVENTS.deleteFailed);
  };
  const input: StaffStepInput =
    post.kind === "questionnaire"
      ? { kind: "questionnaire", answers: post.answers, file: kept ? asStoredFile(kept.stored[0]) : null, removeFile: post.removeFile }
      : { kind: "intro_video", url: post.url, note: post.note };

  try {
    const result = await withAccess<StaffStepSaved | null>(
      actor,
      {
        permission: "candidate_step.manage",
        action,
        record: { type: "application", id: applicationId },
        details: (r) => ({
          applicationId: r.applicationId,
          roleId: r.roleId,
          stepId: r.stepId,
          candidateStepId: r.candidateStepId,
          submissionId: r.submissionId,
          kind: r.kind,
          corrected: r.corrected,
          ...(r.kind === "questionnaire" ? { answerCount: r.answerCount, questionCount: r.questionCount } : {}),
          ...(r.documentId ? { documentId: r.documentId } : {}),
        }),
      },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        return staffRecordStepTx(tx, applicationId, stepId, a.userId, input, corrects);
      },
    );
    if (!result) {
      await cleanUp();
      return fail("not_found", APPLICATION_NOT_FOUND);
    }
    return ok(result);
  } catch (error) {
    await cleanUp();
    return hiringResult(error);
  }
}
