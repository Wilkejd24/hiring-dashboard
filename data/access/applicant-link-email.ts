// Issues a new personal link and queues the email that carries it.

import { recordAuditEvent } from "@/data/core/audit";
import { dropLinkTx, issueLinkTx } from "@/data/hiring/applicant-links";
import { runAfterResponse } from "@/data/http/after-response";
import { CHURCH_NAME } from "@/data/comms/automatic-emails/fields";
import { renderAutoEmail } from "@/data/comms/automatic-emails/render";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { type Tx } from "@/data/platform/db";
import { APPLICANT_LINK_ACTOR, PUBLIC_ACTOR } from "./index";
import { queueSystemMessageTx, type QueuedSystemMessage } from "./messages";
import { applicantLinkUrl, linkBaseUrl } from "./applicant-cookie";

export const LINK_EMAIL_SUBJECT = "Your application link";
export const LINK_PERSONAL_NOTE = "This link is personal. Don't forward it.";

/** Why an issued link was sent (`applicant_link.issued` details.reason). */
export type LinkIssueReason = "link_again" | "acknowledgment" | "repeat_application" | "step_sent" | "welcome" | "welcome_reminder" | "interview" | "interview_copy";

/**
 * Which email carries a new link: the plain link email (default), a step
 * email (story 4.3, kind `step_sent`) or the acknowledgment (story 4.5, kind
 * `acknowledgment`). `actor` is who `applicant_link.issued` names: the public
 * for link again and applications, the system for staff sends.
 */
export type LinkEmail = {
  kind: "applicant_link" | "step_sent" | "acknowledgment" | "welcome" | "welcome_reminder" | "interview";
  subject: string;
  body: (url: string) => string;
  actor: "public" | "system";
  /** Epic 14: Reply-To for this send (the scheduler's address on an interview offer), in place of EMAIL_REPLY_TO. */
  replyTo?: string | null;
};

/** The link email's plain-text body: the role, the link and the personal note. */
export function linkEmailBody(roleTitle: string, url: string, template?: { subject: string; body: string } | null): string {
  return renderAutoEmail("application_link", template, { role: roleTitle, church_name: CHURCH_NAME, applicant_link: url }).body;
}

/**
 * E04-REQ-10, 19 (AD-E4-2, AD-E4-5): in the caller's transaction, issues a new
 * link for the application (ending no other: the applicant's working link
 * keeps working until they open the new one), queues the email through
 * Epic 5's comms (kind `applicant_link`, the token redacted in the stored
 * copy) and records `applicant_link.issued`. The caller runs the returned
 * `send()` after its transaction commits. When nothing could be queued (the
 * person has no email address) the new link is removed again and null is
 * returned, as it is for an unknown application. The link is stamped with
 * the time it is inserted, never a request's start time, so a link issued
 * later is always newer (E04-REQ-18: opening it ends the older ones).
 */
export async function emailLinkTx(
  tx: Tx,
  target: { applicationId: string; roleTitle: string },
  reason: LinkIssueReason,
  email?: LinkEmail,
): Promise<{ linkId: string; queued: QueuedSystemMessage } | null> {
  const issued = await issueLinkTx(tx, target.applicationId);
  if (!issued) return null;
  const url = applicantLinkUrl(issued.token);
  // The plain link email's wording is editable (Settings → Automatic emails); a step or other email passes its own.
  const linkTemplate = email ? null : await automaticTemplateTx(tx, "application_link");
  const queued = await queueSystemMessageTx(tx, APPLICANT_LINK_ACTOR, {
    applicationId: target.applicationId,
    kind: email?.kind ?? "applicant_link",
    subject: email?.subject ?? renderAutoEmail("application_link", linkTemplate, { role: target.roleTitle, church_name: CHURCH_NAME, applicant_link: url }).subject,
    body: email ? email.body(url) : linkEmailBody(target.roleTitle, url, linkTemplate),
    redact: [issued.token],
    ...(email?.replyTo !== undefined ? { replyTo: email.replyTo } : {}),
  });
  if (!queued) {
    await dropLinkTx(tx, issued.linkId);
    return null;
  }
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: "applicant_link.issued",
    outcome: "allowed",
    recordType: "application",
    recordId: target.applicationId,
    details: { applicationId: target.applicationId, linkId: issued.linkId, reason, messageId: queued.messageId, actor: email?.actor ?? PUBLIC_ACTOR.kind },
  });
  return { linkId: issued.linkId, queued };
}

/** True when BETTER_AUTH_URL is usable for link emails; otherwise logs `applicant_link.misconfigured` (no values). */
export function canEmailLinks(): boolean {
  if (linkBaseUrl()) return true;
  console.error("applicant_link.misconfigured", { missing: "BETTER_AUTH_URL" });
  return false;
}

/** Sends each queued link email after the response (AD-E4-5); a failed send shows on the staff Messages card. */
export function sendAfterResponse(queued: (QueuedSystemMessage | null)[]): void {
  for (const q of queued) if (q) runAfterResponse(() => q.send());
}
