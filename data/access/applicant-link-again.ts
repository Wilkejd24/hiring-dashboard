// "Email me my link again".

import { emailSchema as emailAddressSchema } from "@/data/core/email";
import { recordAuditEvent } from "@/data/core/audit";
import { liveApplicationsOfEmailTx } from "@/data/hiring/applicant-links";
import { checkLinkAgainRateTx, linkAgainKeys } from "@/data/hiring/intake-rate-limits";
import { getDb } from "@/data/platform/db";
import { PUBLIC_ACTOR } from "./index";
import { type QueuedSystemMessage } from "./messages";
import { recordCappedRefusal } from "./applicant-gate";
import { canEmailLinks, emailLinkTx, sendAfterResponse } from "./applicant-link-email";

/** E04-REQ-19: the one answer to "Email me my link again", whether or not the email is known. */
export const LINK_AGAIN_CONFIRMATION = "If that email has an application with us, we've sent a new link to it. Check your email.";
export const LINK_AGAIN_INVALID_EMAIL = "Enter the email address you applied with.";

/** Reasons a "link again" request is refused (`applicant_link.request_refused` details.reason). */
export const linkAgainRefusals = ["honeypot", "rate_ip", "rate_email"] as const;

export type LinkAgainAnswer = { status: 200 | 400; body: { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } } };

const emailSchema = emailAddressSchema;

const sameAnswer = (): LinkAgainAnswer => ({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION } });

/**
 * E04-REQ-19 (AD-E4-2, AD-E4-4): "Email me my link again". In order: honeypot
 * → email shape (400) → BETTER_AUTH_URL set (otherwise the same answer, nothing
 * sent) → limits (10 an hour per address, 3 an hour per email) → one
 * transaction that issues a new link for each of the person's live
 * applications (ending none) and queues one email per application, recording
 * `applicant_link.issued` each and `applicant_link.requested` with the count.
 * The emails are sent after the response. Known and unknown emails, the
 * honeypot and the limits all get the same answer; refusals are recorded
 * (`applicant_link.request_refused`, capped per address).
 */
export async function requestLinkAgain(request: { email: string; honeypot: string; ip: string | null }, now: Date = new Date()): Promise<LinkAgainAnswer> {
  const refuse = (reason: (typeof linkAgainRefusals)[number]) =>
    recordCappedRefusal(request.ip, { action: "applicant_link.request_refused", recordType: "applicant_link", recordId: null, details: { reason, actor: PUBLIC_ACTOR.kind } }, now);
  if (request.honeypot.length > 0) {
    await refuse("honeypot");
    return sameAnswer();
  }
  const parsed = emailSchema.safeParse(request.email);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: { code: "invalid_input", message: LINK_AGAIN_INVALID_EMAIL, fields: { email: LINK_AGAIN_INVALID_EMAIL } } } };
  }
  const email = parsed.data;
  // Checked before any lookup, so a known and an unknown email still get the same answer.
  if (!canEmailLinks()) return sameAnswer();
  const keys = await linkAgainKeys(request.ip, email);
  const rate = await getDb().transaction((tx) => checkLinkAgainRateTx(tx, keys, now));
  if (rate !== "ok") {
    await refuse(rate);
    return sameAnswer();
  }

  const queued = await getDb().transaction(async (tx) => {
    const live = await liveApplicationsOfEmailTx(tx, email, now);
    const sent: (QueuedSystemMessage | null)[] = [];
    for (const target of live) sent.push((await emailLinkTx(tx, target, "link_again"))?.queued ?? null);
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "applicant_link.requested",
      outcome: "allowed",
      recordType: "applicant_link",
      recordId: null,
      details: { applicationCount: live.length, messageCount: sent.filter(Boolean).length, actor: PUBLIC_ACTOR.kind },
    });
    return sent;
  });
  sendAfterResponse(queued);
  return sameAnswer();
}
