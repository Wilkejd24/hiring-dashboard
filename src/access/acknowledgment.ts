import { errorFields } from "@/src/core/log";
import { linkTargetTx } from "@/src/hiring/applicant-links";
import { HIRING_PROCESS } from "@/src/hiring/model";
import { stepKindLabel, type StepKind } from "@/src/hiring/setup-definition";
import { applicantStepsTx } from "@/src/hiring/steps";
import type { Tx } from "@/src/platform/db";
import { emailLinkTx } from "./applicant";
import type { QueuedSystemMessage } from "./messages";

/**
 * The acknowledgment (story 4.5, E04-REQ-15, 16, OKR-1, PRD D8): one email
 * for each application made through the public form (and again for a repeat
 * while the application is live), queued in the caller's transaction through
 * Epic 5's comms (kind `acknowledgment`) with a fresh personal link, the link
 * stored as "[personal link]". The caller sends it after the response. Fixed
 * text for now; an editable template comes later through Epic 5. Staff adds
 * and imports never call this.
 */

export const ACKNOWLEDGMENT_CHURCH = "Christ Community Church";
export const ACKNOWLEDGMENT_READY = "ready now";
export const ACKNOWLEDGMENT_LATER = "we'll email you when it's time";
export const ACKNOWLEDGMENT_DONE = "received";

export function acknowledgmentSubject(roleTitle: string): string {
  return `We received your application for ${roleTitle}`;
}

export type AcknowledgedStep = { id: string; kind: StepKind; title: string };

/** "About you (questionnaire)", or just the title when it already names the kind ("Intro video"). */
function stepLine(step: AcknowledgedStep): string {
  const label = stepKindLabel(step.kind);
  return step.title.trim().toLowerCase() === label.toLowerCase() ? step.title : `${step.title} (${label.toLowerCase()})`;
}

/**
 * The acknowledgment's plain-text body (pure): the role, what happens next
 * (the hiring process after "You apply", then the role's steps from the
 * application's own version, each marked ready now, received or later), the
 * personal link, and that replies reach the hiring manager.
 */
export function acknowledgmentText(input: { roleTitle: string; steps: AcknowledgedStep[]; openStepIds: string[]; doneStepIds?: string[]; link: string }): string {
  const open = new Set(input.openStepIds);
  const done = new Set(input.doneStepIds ?? []);
  // The applicant has just done "You apply"; the rest of the process follows.
  const process = HIRING_PROCESS.slice(1).map((p, i) => `${i + 1}. ${p.title}: ${p.detail}`);
  const lines = [`Thank you for applying for ${input.roleTitle} at ${ACKNOWLEDGMENT_CHURCH}.`, "", "What happens next:", ...process];
  if (input.steps.length > 0) {
    lines.push(
      "",
      "Your steps for this role:",
      ...input.steps.map((s) => `- ${stepLine(s)} — ${open.has(s.id) ? ACKNOWLEDGMENT_READY : done.has(s.id) ? ACKNOWLEDGMENT_DONE : ACKNOWLEDGMENT_LATER}`),
    );
  }
  lines.push("", "Your application page (personal; please don't forward it):", input.link, "", "Questions? Reply to this email.");
  return lines.join("\n");
}

/**
 * E04-REQ-15 (AD-E4-5): in the caller's transaction, for an application whose
 * personal link would work (live, or decided at most 30 days ago), issues a
 * fresh link (ending none) and queues the acknowledgment with it, recording
 * `applicant_link.issued` (reason `acknowledgment`, public actor) and
 * Epic 5's `message.created`. Runs in a savepoint: any failure (a person with
 * no email, text out of bounds, a database error) leaves the caller's
 * transaction and the application as they were, is logged with
 * `errorFields` only and returns null. The caller checks `canEmailLinks()`
 * first and runs the returned `send()` after commit.
 */
export async function acknowledgeTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<QueuedSystemMessage | null> {
  try {
    return await tx.transaction(async (sp) => {
      const target = await linkTargetTx(sp, applicationId, now);
      if (!target?.alive) return null;
      const steps = await applicantStepsTx(sp, applicationId);
      const issued = await emailLinkTx(sp, { applicationId, roleTitle: target.roleTitle }, "acknowledgment", now, {
        kind: "acknowledgment",
        subject: acknowledgmentSubject(target.roleTitle),
        body: (link) =>
          acknowledgmentText({
            roleTitle: target.roleTitle,
            steps,
            openStepIds: steps.filter((s) => s.state === "to_do").map((s) => s.id),
            doneStepIds: steps.filter((s) => s.state === "sent").map((s) => s.id),
            link,
          }),
        actor: "public",
      });
      return issued?.queued ?? null;
    });
  } catch (error) {
    console.error("acknowledgment.queue_failed", errorFields(error));
    return null;
  }
}
