// Whether a message may be sent again, and putting it back to Sending.

import { eq } from "drizzle-orm";
import { HiringInputError } from "@/data/hiring/errors";
import * as hiring from "@/data/hiring/schema";
import { person } from "@/data/core/schema";
import { type Tx } from "@/data/platform/db";
import { CHOSE_NOTHING } from "../no-message";
import { retryRule, sameAddress, type MessageKind, type MessageStatus } from "../model";
import * as schema from "../schema";
import { isToldTx } from "../told";
import type { OutgoingMessage } from "./create";
import { messageIdSchema } from "./input";
import { attachmentCount, missingAttachmentCount } from "./attachment-counts";
import { ALREADY_SENT_MESSAGE, REDACTED_RETRY_MESSAGE, NO_DECISION_RETRY_MESSAGE, DECISION_CHANGED_RETRY_MESSAGE, ALREADY_TOLD_RETRY_MESSAGE, REMOVED_FILE_RETRY_MESSAGE, CANCELLED_MESSAGE, WAITING_MESSAGE, STILL_SENDING_MESSAGE, UNCONFIRMED_RESEND_MESSAGE, RESEND_NOT_NEEDED_MESSAGE, ADDRESS_CHANGED_RETRY_MESSAGE } from "./refusals";
import { replyToNowTx } from "./recipient";

/**
 * AD-25, story 6.10: a Failed message, or a Sending one untouched for 10
 * minutes (the send was cut off) and under 23 hours old.
 */
export function canRetry(status: MessageStatus, updatedAt: Date, createdAt: Date, now: Date = new Date()): boolean {
  return retryRule(status, updatedAt, createdAt, now) === "retry";
}

/** Why a message may no longer be sent again (E05-REQ-43; any kind once the address changed), or null. */
export type RetryBlock = "told" | "decision_changed" | "no_decision" | "by_choice" | "address_changed";

/**
 * E05-REQ-43: a decision message is for the decision it was recorded under.
 * While the application has no decision (never decided, or reopened) it is
 * `no_decision`; with one made after the message was recorded,
 * `decision_changed`; once the candidate is told for the
 * current decision (`./told.ts`), `told`; once nothing was chosen to be sent after it was recorded, `by_choice`. Other
 * kinds are never blocked.
 */
export function retryBlock(kind: MessageKind, createdAt: Date, decidedAt: Date | null, told: boolean, noMessageAt: Date | null = null): RetryBlock | null {
  if (kind !== "decision") return null;
  if (!decidedAt) return "no_decision";
  if (decidedAt.getTime() > createdAt.getTime()) return "decision_changed";
  if (told) return "told";
  return noMessageAt && noMessageAt.getTime() >= createdAt.getTime() ? "by_choice" : null;
}

export type RetryPrepared = OutgoingMessage & { fromStatus: MessageStatus; confirmedUnreceived: boolean };

/**
 * E05-REQ-12, AD-25: puts a Failed (or stale Sending) message back to Sending
 * for one more attempt: the same row, the same text and address, `attempts + 1`.
 * After a `refused` failure the idempotency key becomes `<id>/<attempts>` (the
 * service may answer the old key with its stored refusal); after `unreachable`
 * or a stale Sending it stays, so a lost answer never delivers twice. A Sent,
 * fresh Sending or redacted message is refused.
 *
 * Story 6.10: a message Sending 23 hours or more since its last attempt may
 * have been delivered and the service may have forgotten its key, so a plain
 * retry is refused. With `confirmedUnreceived` (the sender checked the
 * candidate didn't receive it) such a message is sent again with a new key
 * `<id>/<attempts>`; the option is refused for any other message.
 * Story 5.5 (E05-REQ-43): a decision message is refused, by either path, once
 * the decision changed since it was recorded or the candidate was told for
 * the current decision. Null when the message is unknown.
 */
export async function prepareRetryTx(
  tx: Tx,
  messageId: string,
  now: Date = new Date(),
  options: { confirmedUnreceived?: boolean } = {},
): Promise<RetryPrepared | null> {
  const confirmedUnreceived = options.confirmedUnreceived === true;
  if (!messageIdSchema.safeParse(messageId).success) return null;
  const [found] = await tx
    .select({
      id: schema.message.id,
      applicationId: schema.message.applicationId,
      roleId: hiring.application.roleId,
      templateId: schema.message.templateId,
      kind: schema.message.kind,
      toEmail: schema.message.toEmail,
      replyTo: schema.message.replyTo,
      subject: schema.message.subject,
      body: schema.message.body,
      status: schema.message.status,
      attempts: schema.message.attempts,
      updatedAt: schema.message.updatedAt,
      createdAt: schema.message.createdAt,
      redacted: schema.message.redacted,
      failure: schema.message.failure,
      idempotencyKey: schema.message.idempotencyKey,
      decidedAt: hiring.application.decidedAt,
      noMessageAt: hiring.application.noMessageAt,
      currentEmail: person.email,
      scheduledFor: schema.message.scheduledFor,
      files: attachmentCount,
      missingFiles: missingAttachmentCount,
    })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(schema.message.id, messageId))
    // The application too: a decision retry and a batch send for it wait for each other.
    .for("update");
  if (!found) return null;
  if (found.status === "sent") throw new HiringInputError("invalid_input", ALREADY_SENT_MESSAGE);
  if (found.redacted || found.kind === "interview") throw new HiringInputError("invalid_input", REDACTED_RETRY_MESSAGE);
  if (found.kind === "decision") {
    const block = retryBlock(found.kind, found.createdAt, found.decidedAt, await isToldTx(tx, found.applicationId, now), found.noMessageAt);
    if (block === "no_decision") throw new HiringInputError("invalid_input", NO_DECISION_RETRY_MESSAGE);
    if (block === "decision_changed") throw new HiringInputError("invalid_input", DECISION_CHANGED_RETRY_MESSAGE);
    if (block === "told") throw new HiringInputError("invalid_input", ALREADY_TOLD_RETRY_MESSAGE);
    if (block === "by_choice") throw new HiringInputError("invalid_input", CHOSE_NOTHING);
  }
  if (found.missingFiles > 0) throw new HiringInputError("invalid_input", REMOVED_FILE_RETRY_MESSAGE);
  const rule = retryRule(found.status, found.updatedAt, found.scheduledFor ?? found.createdAt, now, found.failure);
  if (found.status === "cancelled") throw new HiringInputError("invalid_input", CANCELLED_MESSAGE);
  if (found.status === "scheduled") throw new HiringInputError("invalid_input", WAITING_MESSAGE);
  if (rule === "none") throw new HiringInputError("invalid_input", STILL_SENDING_MESSAGE);
  // Not the old address, and not the new one under this row: a new message says who it went to.
  if (!sameAddress(found.currentEmail, found.toEmail)) throw new HiringInputError("invalid_input", ADDRESS_CHANGED_RETRY_MESSAGE);
  if (rule === "confirm" && !confirmedUnreceived) throw new HiringInputError("invalid_input", UNCONFIRMED_RESEND_MESSAGE);
  if (rule === "retry" && confirmedUnreceived) throw new HiringInputError("invalid_input", RESEND_NOT_NEEDED_MESSAGE);
  const attempts = found.attempts + 1;
  // A new key after a refusal (the service may replay it) or a confirmed resend (the old key may be forgotten).
  const newKey = (found.status === "failed" && found.failure === "refused") || rule === "confirm";
  const idempotencyKey = newKey ? `${found.id}/${attempts}` : found.idempotencyKey;
  await tx
    .update(schema.message)
    .set({ status: "sending", failure: null, attempts, idempotencyKey, updatedAt: now })
    .where(eq(schema.message.id, messageId));
  return {
    messageId: found.id,
    applicationId: found.applicationId,
    roleId: found.roleId,
    templateId: found.templateId,
    kind: found.kind,
    toEmail: found.toEmail,
    replyTo: await replyToNowTx(tx, found.replyTo),
    subject: found.subject,
    body: found.body,
    attempts,
    idempotencyKey,
    files: found.files,
    fromStatus: found.status,
    confirmedUnreceived,
  };
}
