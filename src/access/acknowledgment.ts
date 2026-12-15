import { errorFields, type ErrorFields } from "@/src/core/log";
import { linkTargetTx } from "@/src/hiring/applicant-links";
import { appendHistoryTx } from "@/src/hiring/history";
import { HIRING_PROCESS_AFTER_APPLYING } from "@/src/hiring/model";
import { stepKindLabel, type StepKind } from "@/src/hiring/setup-definition";
import { applicantStepsTx } from "@/src/hiring/steps";
import type { Tx } from "@/src/platform/db";
import { emailLinkTx } from "./applicant";
import { APPLICANT_LINK_ACTOR, recordSystemEvent } from "./index";
import type { QueuedSystemMessage } from "./messages";

/**
 * The acknowledgment (story 4.5, E04-REQ-15, 16, OKR-1, PRD D8): one email
 * for each application made through the public form (and again for a repeat
 * while the application has no outcome), queued in the caller's transaction through
 * Epic 5's comms (kind `acknowledgment`) with a fresh personal link, the link
 * stored as "[personal link]". The caller sends it after the response. Fixed
 * text for now; an editable template comes later through Epic 5. Staff adds
 * and imports never call this.
 */

export const ACKNOWLEDGMENT_CHURCH = "Christ Community Church";
export const ACKNOWLEDGMENT_READY = "ready now";
export const ACKNOWLEDGMENT_LATER = "we'll email you when it's time";
export const ACKNOWLEDGMENT_DONE = "received";

/** Comms' subject limit (one line, at most 200 characters). */
const SUBJECT_MAX = 200;

/** The subject on one line (any run of whitespace, line breaks included, is one space), at most 200 characters (cut with "…"). */
export function acknowledgmentSubject(roleTitle: string): string {
  const subject = `We received your application for ${roleTitle}`.replace(/\s+/g, " ").trim();
  const chars = [...subject];
  return chars.length <= SUBJECT_MAX ? subject : `${chars.slice(0, SUBJECT_MAX - 1).join("").trimEnd()}…`;
}

export type AcknowledgedStep = { id: string; kind: StepKind; title: string };

/** "About you (questionnaire)", or just the title when it already names the kind ("Intro video"). */
function stepLine(step: AcknowledgedStep): string {
  const label = stepKindLabel(step.kind);
  return step.title.trim().toLowerCase() === label.toLowerCase() ? step.title : `${step.title} (${label.toLowerCase()})`;
}

/**
 * The acknowledgment's plain-text body (pure): the role, what happens next
 * (the hiring process after applying, then the role's steps from the
 * application's own version, each marked ready now, received or later), the
 * personal link, and, when replies reach the hiring manager (`replies`:
 * EMAIL_REPLY_TO is set), "Questions? Reply to this email."
 */
export function acknowledgmentText(input: {
  roleTitle: string;
  steps: AcknowledgedStep[];
  openStepIds: string[];
  doneStepIds?: string[];
  link: string;
  replies: boolean;
}): string {
  const open = new Set(input.openStepIds);
  const done = new Set(input.doneStepIds ?? []);
  const process = HIRING_PROCESS_AFTER_APPLYING.map((p, i) => `${i + 1}. ${p.title}: ${p.detail}`);
  const lines = [`Thank you for applying for ${input.roleTitle} at ${ACKNOWLEDGMENT_CHURCH}.`, "", "What happens next:", ...process];
  if (input.steps.length > 0) {
    lines.push(
      "",
      "Your steps for this role:",
      ...input.steps.map((s) => `- ${stepLine(s)} — ${open.has(s.id) ? ACKNOWLEDGMENT_READY : done.has(s.id) ? ACKNOWLEDGMENT_DONE : ACKNOWLEDGMENT_LATER}`),
    );
  }
  lines.push("", "Your application page (personal; please don't forward it):", input.link);
  if (input.replies) lines.push("", "Questions? Reply to this email.");
  return lines.join("\n");
}

/**
 * E04-REQ-15, 16 (AD-E4-5): in the caller's transaction, for an application
 * whose personal link would work (live, or decided at most 30 days ago),
 * issues a fresh link (ending none) and queues an email with it. With no
 * outcome that is the acknowledgment (kind `acknowledgment`, reason
 * `acknowledgment`); a repeat on a closed application gets 4.2's plain link
 * email instead (kind `applicant_link`, reason `repeat_application`). Both
 * record `applicant_link.issued` (public actor) and Epic 5's
 * `message.created`. Runs in a savepoint: a failure (text out of bounds, a
 * database error) rolls back only the savepoint, is logged with
 * `errorFields` only, and is recorded in the caller's transaction as
 * `acknowledgment.queue_failed` (system actor, application id and error kind)
 * and history `message_failed`, so the profile shows it; null is returned and
 * the application stands. The caller checks `canEmailLinks()` first (when it
 * is false, a new or repeat application records the same failure with error
 * `misconfigured` through `recordMisconfiguredTx`) and runs the returned
 * `send()` after commit.
 */
export async function acknowledgeTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<QueuedSystemMessage | null> {
  let kind: "acknowledgment" | "applicant_link" = "acknowledgment";
  try {
    return await tx.transaction(async (sp) => {
      const target = await linkTargetTx(sp, applicationId, now);
      if (!target?.alive) return null;
      if (target.closed) {
        kind = "applicant_link";
        return (await emailLinkTx(sp, { applicationId, roleTitle: target.roleTitle }, "repeat_application"))?.queued ?? null;
      }
      const steps = await applicantStepsTx(sp, applicationId);
      const replies = Boolean(process.env.EMAIL_REPLY_TO?.trim());
      const issued = await emailLinkTx(sp, { applicationId, roleTitle: target.roleTitle }, "acknowledgment", {
        kind: "acknowledgment",
        subject: acknowledgmentSubject(target.roleTitle),
        body: (link) =>
          acknowledgmentText({
            roleTitle: target.roleTitle,
            steps,
            openStepIds: steps.filter((s) => s.state === "to_do").map((s) => s.id),
            doneStepIds: steps.filter((s) => s.state === "sent").map((s) => s.id),
            link,
            replies,
          }),
        actor: "public",
      });
      return issued?.queued ?? null;
    });
  } catch (error) {
    const fields = errorFields(error);
    console.error("acknowledgment.queue_failed", fields);
    await recordAcknowledgmentFailedTx(tx, applicationId, kind, fields);
    return null;
  }
}

/** The error kind recorded when the acknowledgment is not even tried because `BETTER_AUTH_URL` is not set (E04-REQ-16). */
export const ACKNOWLEDGMENT_MISCONFIGURED = "misconfigured";

/**
 * E04-REQ-16: `BETTER_AUTH_URL` is not set, so the email `acknowledgeTx`
 * would have queued for this application (new or repeat) cannot be sent.
 * Records the same failure as a queue failure, with error `misconfigured`
 * and the kind `acknowledgeTx` would have sent: `acknowledgment` while the
 * application has no outcome, `applicant_link` when it is closed but its link
 * still works; nothing when its link no longer works (nothing would have been
 * sent). Runs in a savepoint: a failure to record is logged
 * (`acknowledgment.record_failed`, the error's kind only) and never rolls
 * back the caller's transaction, so the application always stands.
 */
export async function recordMisconfiguredTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<void> {
  try {
    await tx.transaction(async (sp) => {
      const target = await linkTargetTx(sp, applicationId, now);
      if (!target?.alive) return;
      await recordAcknowledgmentFailedTx(sp, applicationId, target.closed ? "applicant_link" : "acknowledgment", { error: ACKNOWLEDGMENT_MISCONFIGURED });
    });
  } catch (error) {
    console.error("acknowledgment.record_failed", errorFields(error));
  }
}

/**
 * E04-REQ-16: records, in the caller's transaction, that an application's
 * acknowledgment (or repeat link email) was not queued: the audit event
 * `acknowledgment.queue_failed` (system actor; the application id and the
 * error's kind only) and the history entry `message_failed` (to the message
 * kind), so the profile shows it. Used by `acknowledgeTx` when queuing fails,
 * and by `recordMisconfiguredTx` when `BETTER_AUTH_URL` is missing (error
 * `misconfigured`).
 */
export async function recordAcknowledgmentFailedTx(
  tx: Tx,
  applicationId: string,
  kind: "acknowledgment" | "applicant_link",
  error: ErrorFields,
): Promise<void> {
  await recordSystemEvent(tx, APPLICANT_LINK_ACTOR, {
    action: "acknowledgment.queue_failed",
    record: { type: "application", id: applicationId },
    details: { applicationId, ...error },
  });
  await appendHistoryTx(tx, { applicationId, actorUserId: null, kind: "message_failed", toValue: kind });
}
