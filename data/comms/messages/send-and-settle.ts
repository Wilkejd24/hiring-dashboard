// Hands a recorded message to the email service, then marks it Sent or Failed.

import { and, eq } from "drizzle-orm";
import { errorFields } from "@/data/core/log";
import { appendHistoryTx } from "@/data/hiring/history";
import { type Tx } from "@/data/platform/db";
import { EmailKeyUsedError, EmailRefusedError, sendEmail } from "@/data/platform/email";
import { messageEmail } from "../email-body";
import { type MessageFailure, type MessageKind, type MessageStatus } from "../model";
import { loadAttachments } from "../attachments";
import * as schema from "../schema";
import type { OutgoingMessage } from "./create";

export type Delivery = { ok: true; providerId: string | null } | { ok: false; failure: MessageFailure };

/**
 * AD-25 step 2: hands the recorded message to the email service, outside any
 * transaction, with its stored idempotency key. Never throws: a
 * refusal or an unreachable service is the result, and a key the service
 * has already taken is Sent (an earlier attempt got there). The log line carries the
 * message id and the error's kind only (the service's text can hold the address).
 */
export async function deliverMessage(message: OutgoingMessage): Promise<Delivery> {
  try {
    const email = messageEmail(message.toEmail, message.subject, message.body, message.replyTo);
    const attachments = message.files ? await loadAttachments(message.messageId) : message.attachments;
    const sent = await sendEmail({ ...email, idempotencyKey: message.idempotencyKey, ...(attachments?.length ? { attachments } : {}) });
    return { ok: true, providerId: sent.id };
  } catch (error) {
    console.error("message.send_failed", { messageId: message.messageId, ...errorFields(error) });
    // The key is this message's own, so the service taking it before means the candidate has an email from it.
    if (error instanceof EmailKeyUsedError) return { ok: true, providerId: null };
    return { ok: false, failure: error instanceof EmailRefusedError ? "refused" : "unreachable" };
  }
}

export type SettledMessage = {
  messageId: string;
  applicationId: string;
  kind: MessageKind;
  status: Exclude<MessageStatus, "sending">;
  failure: MessageFailure | null;
  attempts: number;
};

/**
 * AD-25 step 3, E05-REQ-10, 11, 14: marks a Sending message Sent (provider id,
 * `sent_at`) or Failed (failure code) and appends `message_sent` /
 * `message_failed` to the history, with the kind and no text. Null when the
 * message is no longer Sending on this attempt (another attempt settled it,
 * or a retry re-armed it: a late answer to an earlier attempt changes nothing).
 */
export async function settleMessageTx(
  tx: Tx,
  attempt: { messageId: string; attempts: number; idempotencyKey: string },
  actorUserId: string | null,
  delivery: Delivery,
): Promise<SettledMessage | null> {
  const { messageId } = attempt;
  const now = new Date();
  // A key used again follows a lost answer, and refusing this try says nothing about that one: still unsure.
  const reused = attempt.attempts > 1 && attempt.idempotencyKey !== `${messageId}/${attempt.attempts}`;
  const failure = delivery.ok ? null : reused ? "unreachable" : delivery.failure;
  const [row] = await tx
    .update(schema.message)
    .set(
      delivery.ok
        ? { status: "sent", providerId: delivery.providerId, sentAt: now, failure: null, updatedAt: now }
        : { status: "failed", failure, updatedAt: now },
    )
    .where(and(eq(schema.message.id, messageId), eq(schema.message.status, "sending"), eq(schema.message.attempts, attempt.attempts)))
    .returning({ applicationId: schema.message.applicationId, kind: schema.message.kind, attempts: schema.message.attempts });
  if (!row) return null;
  await appendHistoryTx(tx, {
    applicationId: row.applicationId,
    actorUserId,
    kind: delivery.ok ? "message_sent" : "message_failed",
    toValue: row.kind,
    // The timeline says "couldn't confirm" for these, not "couldn't send".
    fromValue: failure === "unreachable" ? failure : null,
    subjectId: messageId,
  });
  return {
    messageId,
    applicationId: row.applicationId,
    kind: row.kind,
    status: delivery.ok ? "sent" : "failed",
    failure,
    attempts: row.attempts,
  };
}
