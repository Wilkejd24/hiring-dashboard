import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { errorFields } from "@/src/core/log";
import { person, user } from "@/src/core/schema";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError } from "@/src/hiring/errors";
import { appendHistoryTx } from "@/src/hiring/history";
import * as hiring from "@/src/hiring/schema";
import type { Tx } from "@/src/platform/db";
import { EmailRefusedError, sendEmail } from "@/src/platform/email";
import { messageEmail } from "./email-body";
import { fillInValues, fillTemplate, unfilledFillIns } from "./fill-ins";
import {
  BODY_MAX_LENGTH,
  sendableMessageKinds,
  STALE_SENDING_MS,
  SUBJECT_MAX_LENGTH,
  type MessageFailure,
  type MessageKind,
  type MessageStatus,
  type SendableMessageKind,
} from "./model";
import * as schema from "./schema";

/**
 * Messages to applicants (E05-REQ-01..17, AD-24..27). Each `…Tx` operation
 * takes an open transaction and checks no app-role permission: callers reach
 * them through `src/access/messages.ts`. `deliverMessage` is the one step
 * that runs outside a transaction (AD-25): record first, send, then settle.
 */

export const messageIdSchema = z.uuid();
export const templateIdSchema = z.uuid();

/** E05-REQ-03, 05, 15: what the person sends, as edited. Trimmed at the ends only, so line breaks are kept. */
export const messageSchema = z.object({
  templateId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid({ error: "Choose a template." }).nullable()),
  kind: z.enum(sendableMessageKinds, { error: "Choose update or decision." }),
  subject: z
    .string({ error: "Enter a subject." })
    .trim()
    .min(1, { error: "Enter a subject." })
    .max(SUBJECT_MAX_LENGTH, { error: "Keep the subject under 200 characters." }),
  body: z
    .string({ error: "Write the message." })
    .trim()
    .min(1, { error: "Write the message." })
    .max(BODY_MAX_LENGTH, { error: "Keep the message under 10,000 characters." }),
});
export type MessageInput = z.infer<typeof messageSchema>;

/**
 * A system send (E04's automatic acknowledgment, arch-epic "Contract offered
 * to E04"): no sender, no template, kind `acknowledgment`, Reply-To optional.
 */
export const systemMessageSchema = z.object({
  applicationId: z.uuid(),
  kind: z.literal("acknowledgment"),
  subject: messageSchema.shape.subject,
  body: messageSchema.shape.body,
  replyTo: z.email().nullable().default(null),
});
export type SystemMessageInput = z.input<typeof systemMessageSchema>;

export const TEMPLATE_NOT_FOUND = "This template isn't available. Reload the page and choose another.";
export const NO_EMAIL_MESSAGE = "This candidate has no email address, so the dashboard can't send a message.";
export const ALREADY_SENT_MESSAGE = "This message was already sent.";
export const STILL_SENDING_MESSAGE = "This message is already sent or still sending. Reload the page.";

export type TemplateOption = { id: string; name: string; kind: SendableMessageKind };

/** The active templates for the Send message dialog (E05-REQ-20: retired ones are not offered), updates first, by name. */
export async function listTemplatesTx(tx: Tx): Promise<TemplateOption[]> {
  const rows = await tx
    .select({ id: schema.messageTemplate.id, name: schema.messageTemplate.name, kind: schema.messageTemplate.kind })
    .from(schema.messageTemplate)
    .where(isNull(schema.messageTemplate.retiredAt))
    .orderBy(asc(schema.messageTemplate.kind), asc(schema.messageTemplate.name));
  return rows.filter((r): r is TemplateOption => r.kind !== "acknowledgment");
}

type Recipient = { applicationId: string; roleId: string; roleTitle: string; personName: string; email: string | null };

async function recipientTx(tx: Tx, applicationId: string): Promise<Recipient | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({
      applicationId: hiring.application.id,
      roleId: hiring.role.id,
      roleTitle: hiring.role.title,
      personName: person.name,
      email: person.email,
    })
    .from(hiring.application)
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(hiring.application.id, applicationId));
  return row ?? null;
}

async function senderTx(tx: Tx, userId: string): Promise<{ name: string; email: string }> {
  const [row] = await tx.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId));
  return row;
}

async function activeTemplateTx(tx: Tx, templateId: string) {
  if (!templateIdSchema.safeParse(templateId).success) return null;
  const [found] = await tx
    .select()
    .from(schema.messageTemplate)
    .where(and(eq(schema.messageTemplate.id, templateId), isNull(schema.messageTemplate.retiredAt)));
  return found && found.kind !== "acknowledgment" ? found : null;
}

export type MessageDraft = {
  applicationId: string;
  roleId: string;
  templateId: string;
  kind: SendableMessageKind;
  subject: string;
  body: string;
};

/**
 * E05-REQ-02, AD-26: the template's subject and body with the fill-ins
 * replaced from the server's data (the person's name, the role's current
 * title, the sender's name). Null when the application is unknown; an unknown
 * or retired template is `not_found`.
 */
export async function draftMessageTx(tx: Tx, applicationId: string, templateId: string, senderUserId: string): Promise<MessageDraft | null> {
  const recipient = await recipientTx(tx, applicationId);
  if (!recipient) return null;
  const template = await activeTemplateTx(tx, templateId);
  if (!template) throw new HiringInputError("not_found", TEMPLATE_NOT_FOUND);
  const sender = await senderTx(tx, senderUserId);
  const values = fillInValues({ personName: recipient.personName, roleTitle: recipient.roleTitle, senderName: sender.name });
  return {
    applicationId,
    roleId: recipient.roleId,
    templateId: template.id,
    kind: template.kind as SendableMessageKind,
    subject: fillTemplate(template.subject, values),
    body: fillTemplate(template.body, values),
  };
}

/** A recorded message, as the send step needs it. */
export type OutgoingMessage = {
  messageId: string;
  applicationId: string;
  roleId: string;
  templateId: string | null;
  kind: MessageKind;
  toEmail: string;
  replyTo: string | null;
  subject: string;
  body: string;
  attempts: number;
};

/**
 * The sender of a message: a user (Reply-To is their address), or a system
 * send (E04's acknowledgment) with no user and an optional Reply-To.
 */
export type MessageSender = { userId: string } | { system: true; replyTo: string | null };

/**
 * E05-REQ-04, 06, 07, 08, 09, INV-8, AD-25 step 1: records the message as
 * Sending. The recipient is the application's own person's email address,
 * read here; Reply-To is the sender's address, read here. Refuses (nothing
 * recorded) a person with no email address and a subject or body that still
 * holds a `{…}`. Null when the application is unknown.
 */
export async function createMessageTx(
  tx: Tx,
  applicationId: string,
  sender: MessageSender,
  input: MessageInput | (Omit<MessageInput, "kind"> & { kind: MessageKind }),
): Promise<OutgoingMessage | null> {
  const recipient = await recipientTx(tx, applicationId);
  if (!recipient) return null;
  if (!recipient.email) throw new HiringInputError("invalid_input", NO_EMAIL_MESSAGE);
  for (const field of ["subject", "body"] as const) {
    const left = unfilledFillIns(input[field]);
    if (left.length > 0) {
      const message = `Replace ${left.join(", ")} before sending.`;
      throw new HiringInputError("invalid_input", message, { [field]: message });
    }
  }
  if (input.templateId) {
    const [found] = await tx
      .select({ id: schema.messageTemplate.id })
      .from(schema.messageTemplate)
      .where(eq(schema.messageTemplate.id, input.templateId));
    if (!found) throw new HiringInputError("not_found", TEMPLATE_NOT_FOUND);
  }
  const sentBy = "userId" in sender ? sender.userId : null;
  const replyTo = "userId" in sender ? (await senderTx(tx, sender.userId)).email : sender.replyTo;
  const now = new Date();
  const messageId = uuidv7();
  await tx.insert(schema.message).values({
    id: messageId,
    applicationId,
    kind: input.kind,
    templateId: input.templateId ?? null,
    toEmail: recipient.email,
    replyTo,
    subject: input.subject,
    body: input.body,
    status: "sending",
    attempts: 1,
    sentBy,
    createdAt: now,
    updatedAt: now,
  });
  return {
    messageId,
    applicationId,
    roleId: recipient.roleId,
    templateId: input.templateId ?? null,
    kind: input.kind,
    toEmail: recipient.email,
    replyTo,
    subject: input.subject,
    body: input.body,
    attempts: 1,
  };
}

export type Delivery = { ok: true; providerId: string | null } | { ok: false; failure: MessageFailure };

/**
 * AD-25 step 2: hands the recorded message to the email service, outside any
 * transaction, with the message id as the idempotency key. Never throws: a
 * refusal or an unreachable service is the result. The log line carries the
 * message id and the error's kind only (the service's text can hold the address).
 */
export async function deliverMessage(message: OutgoingMessage): Promise<Delivery> {
  try {
    const email = messageEmail(message.toEmail, message.subject, message.body, message.replyTo);
    const sent = await sendEmail({ ...email, idempotencyKey: message.messageId });
    return { ok: true, providerId: sent.id };
  } catch (error) {
    console.error("message.send_failed", { messageId: message.messageId, ...errorFields(error) });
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
 * message is no longer Sending (another attempt settled it first).
 */
export async function settleMessageTx(tx: Tx, messageId: string, actorUserId: string | null, delivery: Delivery): Promise<SettledMessage | null> {
  const now = new Date();
  const [row] = await tx
    .update(schema.message)
    .set(
      delivery.ok
        ? { status: "sent", providerId: delivery.providerId, sentAt: now, failure: null, updatedAt: now }
        : { status: "failed", failure: delivery.failure, updatedAt: now },
    )
    .where(and(eq(schema.message.id, messageId), eq(schema.message.status, "sending")))
    .returning({ applicationId: schema.message.applicationId, kind: schema.message.kind, attempts: schema.message.attempts });
  if (!row) return null;
  await appendHistoryTx(tx, {
    applicationId: row.applicationId,
    actorUserId,
    kind: delivery.ok ? "message_sent" : "message_failed",
    toValue: row.kind,
    subjectId: messageId,
  });
  return {
    messageId,
    applicationId: row.applicationId,
    kind: row.kind,
    status: delivery.ok ? "sent" : "failed",
    failure: delivery.ok ? null : delivery.failure,
    attempts: row.attempts,
  };
}

/** AD-25: a Failed message, or a Sending one untouched for 10 minutes (the send was cut off). */
export function canRetry(status: MessageStatus, updatedAt: Date, now: Date = new Date()): boolean {
  return status === "failed" || (status === "sending" && now.getTime() - updatedAt.getTime() >= STALE_SENDING_MS);
}

export type RetryPrepared = OutgoingMessage & { fromStatus: MessageStatus };

/**
 * E05-REQ-12, AD-25: puts a Failed (or stale Sending) message back to Sending
 * for one more attempt: the same row, the same text and address, `attempts + 1`;
 * the id stays the idempotency key. A Sent or fresh Sending message is refused.
 * Null when the message is unknown.
 */
export async function prepareRetryTx(tx: Tx, messageId: string, now: Date = new Date()): Promise<RetryPrepared | null> {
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
    })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .where(eq(schema.message.id, messageId))
    .for("update", { of: schema.message });
  if (!found) return null;
  if (found.status === "sent") throw new HiringInputError("invalid_input", ALREADY_SENT_MESSAGE);
  if (!canRetry(found.status, found.updatedAt, now)) throw new HiringInputError("invalid_input", STILL_SENDING_MESSAGE);
  const attempts = found.attempts + 1;
  await tx
    .update(schema.message)
    .set({ status: "sending", failure: null, attempts, updatedAt: now })
    .where(eq(schema.message.id, messageId));
  return {
    messageId: found.id,
    applicationId: found.applicationId,
    roleId: found.roleId,
    templateId: found.templateId,
    kind: found.kind,
    toEmail: found.toEmail,
    replyTo: found.replyTo,
    subject: found.subject,
    body: found.body,
    attempts,
    fromStatus: found.status,
  };
}

/** One message as the profile shows it (E05-REQ-13). */
export type MessageItem = {
  id: string;
  kind: MessageKind;
  subject: string;
  body: string;
  toEmail: string;
  status: MessageStatus;
  failure: MessageFailure | null;
  senderName: string | null;
  createdAt: Date;
  sentAt: Date | null;
  attempts: number;
  /** Failed, or Sending for 10 minutes: Try again is offered. */
  retryable: boolean;
};

/** E05-REQ-13: every message on the application, newest first, with its sender's name. */
export async function listMessagesTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<MessageItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select({
      id: schema.message.id,
      kind: schema.message.kind,
      subject: schema.message.subject,
      body: schema.message.body,
      toEmail: schema.message.toEmail,
      status: schema.message.status,
      failure: schema.message.failure,
      senderName: user.name,
      createdAt: schema.message.createdAt,
      updatedAt: schema.message.updatedAt,
      sentAt: schema.message.sentAt,
      attempts: schema.message.attempts,
    })
    .from(schema.message)
    .leftJoin(user, eq(user.id, schema.message.sentBy))
    .where(eq(schema.message.applicationId, applicationId))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id));
  return rows.map(({ updatedAt, ...r }) => ({
    ...r,
    failure: r.failure as MessageFailure | null,
    retryable: canRetry(r.status, updatedAt, now),
  }));
}
