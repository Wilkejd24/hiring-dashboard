import { fail, ok, type ActionResult } from "@/src/core/result";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError, isHiringInputError } from "@/src/hiring/errors";
import { roleIdSchema } from "@/src/hiring/roles";
import {
  reopenStepTx,
  saveStepsTx,
  sendStepTx,
  stepsInputSchema,
  submitQuestionnaireTx,
  type StepChange,
  type StepsSave,
  type StepSubmitted,
} from "@/src/hiring/steps";
import { canEmailLinks, emailLinkTx, LINK_PERSONAL_NOTE, sendAfterResponse, withApplicantAccess, type LinkEmail } from "./applicant";
import { APPLICATION_NOT_FOUND } from "./candidates";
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

export function stepEmailBody(roleTitle: string, stepTitle: string, url: string): string {
  return [
    `There is a next step in your application for ${roleTitle}: ${stepTitle}.`,
    "",
    "Open your personal page to complete it:",
    "",
    url,
    "",
    LINK_PERSONAL_NOTE,
  ].join("\n");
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
async function emailStepTx(tx: Tx, change: StepChange, now: Date): Promise<{ linkId: string; queued: QueuedSystemMessage }> {
  const email: LinkEmail = {
    kind: "step_sent",
    subject: STEP_EMAIL_SUBJECT,
    body: (url) => stepEmailBody(change.roleTitle, change.stepTitle, url),
    actor: "system",
  };
  const sent = await emailLinkTx(tx, { applicationId: change.applicationId, roleTitle: change.roleTitle }, "step_sent", now, email);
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
        const done = await change(tx, a.userId, now);
        if (!done) return null;
        const sent = await emailStepTx(tx, done, now);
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
  status: 200 | 400 | 403 | 409;
  body: { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
};

export const LINK_STOPPED = "Your link has stopped working. Ask for a new one by email.";

/**
 * E04-REQ-29, 31, INV-8: the applicant submits a questionnaire on their own
 * page. The application comes from the link only; the step id is looked up
 * in that application's own version. 200 when stored (event
 * `candidate_step.submitted` with counts); 400 with field messages when a
 * required answer is missing; 403 when the link no longer works; 409 when a
 * rule refuses (unknown step, not sent, already sent, closed: recorded as
 * refused with the rule, nothing stored).
 */
export async function submitQuestionnaire(
  token: string | null | undefined,
  stepId: string,
  answers: Record<string, unknown>,
  context: { ip: string | null; now?: Date },
): Promise<StepSubmitAnswer> {
  if (!token) return { status: 403, body: { ok: false, error: { code: "link_required", message: LINK_STOPPED } } };
  try {
    const result = await withApplicantAccess<StepSubmitted | null>(
      token,
      {
        action: "candidate_step.submitted",
        details: (r) => ({ stepId: r.stepId, candidateStepId: r.candidateStepId, submissionId: r.submissionId, answerCount: r.answerCount, questionCount: r.questionCount }),
      },
      (tx, a) => submitQuestionnaireTx(tx, a.applicationId, stepId, answers, context.now),
      context,
    );
    if (result.ok) {
      return result.value
        ? { status: 200, body: { ok: true } }
        : { status: 403, body: { ok: false, error: { code: "link_required", message: LINK_STOPPED } } };
    }
    if (result.denied) return { status: 409, body: { ok: false, error: { code: result.rule, message: result.denied.message } } };
    return { status: 403, body: { ok: false, error: { code: "link_refused", message: LINK_STOPPED } } };
  } catch (error) {
    if (isHiringInputError(error)) {
      return { status: 400, body: { ok: false, error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } } };
    }
    throw error;
  }
}
