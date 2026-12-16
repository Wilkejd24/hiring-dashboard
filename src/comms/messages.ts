import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { recordAuditEvent } from "@/src/core/audit";
import { errorFields } from "@/src/core/log";
import { person, user } from "@/src/core/schema";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError } from "@/src/hiring/errors";
import { appendHistoryTx } from "@/src/hiring/history";
import * as hiring from "@/src/hiring/schema";
import { getDb, type Tx } from "@/src/platform/db";
import { EmailRefusedError, sendEmail } from "@/src/platform/email";
import { messageEmail } from "./email-body";
import { fillInValues, fillTemplate, unfilledFillIns } from "./fill-ins";
import {
  BODY_MAX_LENGTH,
  retryRule,
  sendableMessageKinds,
  STALE_SENDING_MS,
  SUBJECT_MAX_LENGTH,
  systemMessageKinds,
  type MessageDelivery,
  type MessageFailure,
  type MessageKind,
  type MessageStatus,
  type SendableMessageKind,
  type SystemMessageKind,
} from "./model";
import * as schema from "./schema";
import { isToldTx } from "./told";

/**
 * Messages to applicants (E05-REQ-01..17, AD-24..27). Each `…Tx` operation
 * takes an open transaction and checks no app-role permission: callers reach
 * them through `src/access/messages.ts`. `deliverMessage` is the one step
 * that runs outside a transaction (AD-25): record first, send, then settle.
 */

export const messageIdSchema = z.uuid();
export const templateIdSchema = z.uuid();

export const SUBJECT_TOO_LONG = "Keep the subject to 200 characters or fewer.";
export const BODY_TOO_LONG = "Keep the message to 10,000 characters or fewer.";
export const SUBJECT_ONE_LINE = "Keep the subject on one line.";

/**
 * E05-REQ-03, 05, 15: what the person sends, as edited. Trimmed at the ends
 * only, so the body's line breaks are kept; the subject is one line.
 * `messageId` is made by the dialog when it opens, so a second Send of the
 * same dialog (another tab, a reload, a double click) records nothing new.
 */
export const messageSchema = z.object({
  messageId: z.uuid({ error: "Reload the page and try again." }),
  templateId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid({ error: "Choose a template." }).nullable()),
  kind: z.enum(sendableMessageKinds, { error: "Choose update or decision." }),
  subject: z
    .string({ error: "Enter a subject." })
    .trim()
    .min(1, { error: "Enter a subject." })
    .max(SUBJECT_MAX_LENGTH, { error: SUBJECT_TOO_LONG })
    .refine((v) => !/[\r\n]/.test(v), { error: SUBJECT_ONE_LINE }),
  body: z
    .string({ error: "Write the message." })
    .trim()
    .min(1, { error: "Write the message." })
    .max(BODY_MAX_LENGTH, { error: BODY_TOO_LONG }),
});
export type MessageInput = z.infer<typeof messageSchema>;


export const TEMPLATE_NOT_FOUND = "This template isn't available. Reload the page and choose another.";
export const NO_EMAIL_MESSAGE = "This candidate has no email address, so the dashboard can't send a message.";
export const ALREADY_SENT_MESSAGE = "This message was already sent.";
export const REDACTED_RETRY_MESSAGE = "This message held a personal link. Send a new one instead.";
export const MESSAGE_NOT_FOUND = "This message isn't available. Reload the page.";
export const STILL_SENDING_MESSAGE = "This message is already sent or still sending. Reload the page.";
/** Story 6.10: a plain retry of a message stuck Sending 23 hours or more. */
export const UNCONFIRMED_RESEND_MESSAGE =
  "This message may have reached the candidate. Check with them, then use Send again and confirm they didn't receive it.";
/** E05-REQ-43: a decision message is not sent again once the candidate was told for the current decision. */
export const ALREADY_TOLD_RETRY_MESSAGE = "This candidate was already told.";
/** E05-REQ-43: nor once the decision changed (reopened, or decided again) since it was recorded. */
export const DECISION_CHANGED_RETRY_MESSAGE = "The decision changed since this message.";
/** E05-REQ-43: nor while the application has no decision (never decided, or reopened). */
export const NO_DECISION_RETRY_MESSAGE = "This application has no decision now. Send a new message instead.";
/** Story 6.10: a confirmed resend of a message that doesn't need one (Failed, or stuck under 23 hours). */
export const RESEND_NOT_NEEDED_MESSAGE = "This message doesn't need a confirmed resend. Reload the page.";

const isSendable = (kind: MessageKind): kind is SendableMessageKind => (sendableMessageKinds as readonly string[]).includes(kind);

export type TemplateOption = { id: string; name: string; kind: SendableMessageKind };

/** The active templates for the Send message dialog (E05-REQ-20: retired ones are not offered), updates first, by name. */
export async function listTemplatesTx(tx: Tx): Promise<TemplateOption[]> {
  const rows = await tx
    .select({ id: schema.messageTemplate.id, name: schema.messageTemplate.name, kind: schema.messageTemplate.kind })
    .from(schema.messageTemplate)
    .where(isNull(schema.messageTemplate.retiredAt))
    .orderBy(asc(schema.messageTemplate.kind), asc(schema.messageTemplate.name));
  return rows.filter((r): r is TemplateOption => isSendable(r.kind));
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
  return found && isSendable(found.kind) ? found : null;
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
  /** Sent to the email service as its idempotency key (the `idempotency_key` column). */
  idempotencyKey: string;
};

/** The same dialog's Send arrived again: nothing new is recorded or sent. */
export type AlreadyRecorded = { alreadyRecorded: true; messageId: string; status: MessageStatus };

/** The staff member sending a message; Reply-To is their address (E05-REQ-08). */
export type MessageSender = { userId: string };

/**
 * E05-REQ-04, 06, 07, 08, 09, INV-8, AD-25 step 1: records the message as
 * Sending. The recipient is the application's own person's email address,
 * read here; Reply-To is the sender's address, read here. Refuses (nothing
 * recorded) a person with no email address and a subject or body that still
 * holds a `{…}`, and a retired or unknown template. The row's id is the
 * dialog's `messageId`: if that id is already recorded for this application,
 * returns `alreadyRecorded` (nothing written); for another application,
 * `not_found`. Null when the application is unknown.
 */
export async function createMessageTx(
  tx: Tx,
  applicationId: string,
  sender: MessageSender,
  input: MessageInput,
): Promise<OutgoingMessage | AlreadyRecorded | null> {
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
  if (input.templateId && !(await activeTemplateTx(tx, input.templateId))) throw new HiringInputError("not_found", TEMPLATE_NOT_FOUND);
  const sentBy = sender.userId;
  const replyTo = (await senderTx(tx, sender.userId)).email;
  const now = new Date();
  const messageId = input.messageId;
  // A concurrent Send of the same id waits here for the first to commit, then finds it below.
  const inserted = await tx
    .insert(schema.message)
    .values({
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
    idempotencyKey: messageId,
    sentBy,
    createdAt: now,
    updatedAt: now,
    })
    .onConflictDoNothing({ target: schema.message.id })
    .returning({ id: schema.message.id });
  if (inserted.length === 0) {
    const [existing] = await tx
      .select({ applicationId: schema.message.applicationId, status: schema.message.status })
      .from(schema.message)
      .where(eq(schema.message.id, messageId));
    if (!existing || existing.applicationId !== applicationId) throw new HiringInputError("not_found", MESSAGE_NOT_FOUND);
    return { alreadyRecorded: true, messageId, status: existing.status };
  }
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
    idempotencyKey: messageId,
  };
}

export type Delivery = { ok: true; providerId: string | null } | { ok: false; failure: MessageFailure };

/**
 * AD-25 step 2: hands the recorded message to the email service, outside any
 * transaction, with its stored idempotency key. Never throws: a
 * refusal or an unreachable service is the result. The log line carries the
 * message id and the error's kind only (the service's text can hold the address).
 */
export async function deliverMessage(message: OutgoingMessage): Promise<Delivery> {
  try {
    const email = messageEmail(message.toEmail, message.subject, message.body, message.replyTo);
    const sent = await sendEmail({ ...email, idempotencyKey: message.idempotencyKey });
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
 * message is no longer Sending on this attempt (another attempt settled it,
 * or a retry re-armed it: a late answer to an earlier attempt changes nothing).
 */
export async function settleMessageTx(
  tx: Tx,
  attempt: { messageId: string; attempts: number },
  actorUserId: string | null,
  delivery: Delivery,
): Promise<SettledMessage | null> {
  const { messageId } = attempt;
  const now = new Date();
  const [row] = await tx
    .update(schema.message)
    .set(
      delivery.ok
        ? { status: "sent", providerId: delivery.providerId, sentAt: now, failure: null, updatedAt: now }
        : { status: "failed", failure: delivery.failure, updatedAt: now },
    )
    .where(and(eq(schema.message.id, messageId), eq(schema.message.status, "sending"), eq(schema.message.attempts, attempt.attempts)))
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

/**
 * AD-25, story 6.10: a Failed message, or a Sending one untouched for 10
 * minutes (the send was cut off) and under 23 hours old.
 */
export function canRetry(status: MessageStatus, updatedAt: Date, createdAt: Date, now: Date = new Date()): boolean {
  return retryRule(status, updatedAt, createdAt, now) === "retry";
}

/** Why a decision message may no longer be sent again (E05-REQ-43), or null. */
export type RetryBlock = "told" | "decision_changed" | "no_decision";

/**
 * E05-REQ-43: a decision message is for the decision it was recorded under.
 * While the application has no decision (never decided, or reopened) it is
 * `no_decision`; with one made after the message was recorded,
 * `decision_changed`; once the candidate is told for the
 * current decision (`./told.ts`), `told`. Other kinds are never blocked.
 */
function retryBlock(kind: MessageKind, createdAt: Date, decidedAt: Date | null, told: boolean): RetryBlock | null {
  if (kind !== "decision") return null;
  if (!decidedAt) return "no_decision";
  if (decidedAt.getTime() > createdAt.getTime()) return "decision_changed";
  return told ? "told" : null;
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
    })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .where(eq(schema.message.id, messageId))
    // The application too: a decision retry and a batch send for it wait for each other.
    .for("update");
  if (!found) return null;
  if (found.status === "sent") throw new HiringInputError("invalid_input", ALREADY_SENT_MESSAGE);
  if (found.redacted) throw new HiringInputError("invalid_input", REDACTED_RETRY_MESSAGE);
  if (found.kind === "decision") {
    const block = retryBlock(found.kind, found.createdAt, found.decidedAt, await isToldTx(tx, found.applicationId, now));
    if (block === "no_decision") throw new HiringInputError("invalid_input", NO_DECISION_RETRY_MESSAGE);
    if (block === "decision_changed") throw new HiringInputError("invalid_input", DECISION_CHANGED_RETRY_MESSAGE);
    if (block === "told") throw new HiringInputError("invalid_input", ALREADY_TOLD_RETRY_MESSAGE);
  }
  const rule = retryRule(found.status, found.updatedAt, found.createdAt, now);
  if (rule === "none") throw new HiringInputError("invalid_input", STILL_SENDING_MESSAGE);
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
    replyTo: found.replyTo,
    subject: found.subject,
    body: found.body,
    attempts,
    idempotencyKey,
    fromStatus: found.status,
    confirmedUnreceived,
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
  /** A system send whose stored copy hides a personal link: never retried. */
  redacted: boolean;
  /** Failed, or Sending for 10 minutes to under 23 hours, not redacted and not blocked: Try again is offered. */
  retryable: boolean;
  /** Sending for 23 hours or more, not redacted and not blocked (story 6.10): only Send again, after confirming, is offered. */
  resendable: boolean;
  /**
   * E05-REQ-43: a Failed or stale-Sending decision message not sent again because the candidate was told, the decision
   * changed, or there is no decision now; null otherwise (and for a fresh Sending or Sent message).
   */
  retryBlocked: RetryBlock | null;
  /** Sending for 10 minutes: the send was cut off or its result was not recorded; it may not have been sent. */
  unconfirmed: boolean;
  /** Story 9.5 (E09-REQ-19, 20): what the email service reported after a Sent message, and when; null until it reports. */
  delivery: MessageDelivery | null;
  deliveryAt: Date | null;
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
      redacted: schema.message.redacted,
      delivery: schema.message.delivery,
      deliveryAt: schema.message.deliveryAt,
    })
    .from(schema.message)
    .leftJoin(user, eq(user.id, schema.message.sentBy))
    .where(eq(schema.message.applicationId, applicationId))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id));
  const decisions = rows.some((r) => r.kind === "decision" && r.status !== "sent");
  const [app] = decisions
    ? await tx.select({ decidedAt: hiring.application.decidedAt }).from(hiring.application).where(eq(hiring.application.id, applicationId))
    : [];
  const told = decisions ? await isToldTx(tx, applicationId, now) : false;
  return rows.map(({ updatedAt, ...r }) => {
    const rule = retryRule(r.status, updatedAt, r.createdAt, now);
    // Only a message that could otherwise go again (Failed, or Sending 10 minutes or more) says why it won't.
    const blocked = rule === "none" ? null : retryBlock(r.kind, r.createdAt, app?.decidedAt ?? null, told);
    return {
      ...r,
      failure: r.failure as MessageFailure | null,
      delivery: r.delivery as MessageDelivery | null,
      retryable: !r.redacted && !blocked && rule === "retry",
      resendable: !r.redacted && !blocked && rule === "confirm",
      retryBlocked: blocked,
      unconfirmed: r.status === "sending" && now.getTime() - updatedAt.getTime() >= STALE_SENDING_MS,
    };
  });
}

/** A system job sending without a person (structurally `SystemActor` in `src/access/`). */
export type SystemSender = { kind: "system"; job: string };

export type SystemMessageInput = {
  applicationId: string;
  kind: SystemMessageKind;
  subject: string;
  body: string;
  /** Text (a personal link) that is sent but never stored: replaced by "[personal link]" in the stored copy. */
  redact?: string[];
};

export const PERSONAL_LINK = "[personal link]";

/**
 * A system send's subject or body is out of bounds. Thrown before any SQL
 * runs, so the caller can catch it and its transaction is still usable.
 */
export class SystemMessageInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SystemMessageInputError";
  }
}

const codePoints = (s: string) => [...s].length;

/** The same limits as a staff send (and the table's checks), for the text sent and the text stored. */
function checkSystemText(subject: string, body: string) {
  if (subject.trim() === "" || codePoints(subject) > SUBJECT_MAX_LENGTH) throw new SystemMessageInputError("The subject must be 1 to 200 characters.");
  if (/[\r\n]/.test(subject)) throw new SystemMessageInputError(SUBJECT_ONE_LINE);
  if (body.trim() === "" || codePoints(body) > BODY_MAX_LENGTH) throw new SystemMessageInputError("The body must be 1 to 10,000 characters.");
}

export type QueuedSystemMessage = { messageId: string; send: () => Promise<"sent" | "failed"> };

/**
 * The system send for E04 (arch-epic "Contract offered to E04", AD-25), in
 * the CALLER's transaction: records the message as Sending to the
 * application's own person's address (INV-8), with no sender, Reply-To
 * EMAIL_REPLY_TO (or none), and `message.created` as the system actor
 * (`details.actor: "system"`, ids and enums only). Every `redact` string is
 * replaced by "[personal link]" in the stored subject and body (`redacted`
 * then true). Null, storing nothing, when the person has no email address or
 * the application is unknown. A subject or body out of bounds (sent or
 * stored) throws SystemMessageInputError before any SQL runs.
 *
 * The returned `send()` holds the unredacted text. The caller calls it after
 * its transaction commits (never inside it): it sends with the message id as
 * the idempotency key, then settles in its own transaction (`message.delivered`
 * or `message.failed`, history with no actor). It never throws.
 */
export async function queueSystemMessageTx(tx: Tx, actor: SystemSender, input: SystemMessageInput): Promise<QueuedSystemMessage | null> {
  if (actor?.kind !== "system") throw new Error("queueSystemMessageTx needs a system actor");
  if (!(systemMessageKinds as readonly string[]).includes(input.kind)) throw new Error("queueSystemMessageTx needs a system message kind");
  const hide = (text: string) => (input.redact ?? []).filter((r) => r !== "").reduce((t, r) => t.split(r).join(PERSONAL_LINK), text);
  const storedSubject = hide(input.subject);
  const storedBody = hide(input.body);
  checkSystemText(input.subject, input.body);
  checkSystemText(storedSubject, storedBody);
  const recipient = await recipientTx(tx, input.applicationId);
  if (!recipient?.email) return null;

  const redacted = storedSubject !== input.subject || storedBody !== input.body;
  const replyTo = process.env.EMAIL_REPLY_TO?.trim() || null;
  const now = new Date();
  const messageId = uuidv7();
  await tx.insert(schema.message).values({
    id: messageId,
    applicationId: input.applicationId,
    kind: input.kind,
    templateId: null,
    toEmail: recipient.email,
    replyTo,
    subject: storedSubject,
    body: storedBody,
    status: "sending",
    attempts: 1,
    idempotencyKey: messageId,
    redacted,
    sentBy: null,
    createdAt: now,
    updatedAt: now,
  });
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: "message.created",
    outcome: "allowed",
    recordType: "message",
    recordId: messageId,
    details: { applicationId: input.applicationId, roleId: recipient.roleId, kind: input.kind, status: "sending", attempts: 1, redacted, actor: "system" },
  });

  const outgoing: OutgoingMessage = {
    messageId,
    applicationId: input.applicationId,
    roleId: recipient.roleId,
    templateId: null,
    kind: input.kind,
    toEmail: recipient.email,
    replyTo,
    subject: input.subject,
    body: input.body,
    attempts: 1,
    idempotencyKey: messageId,
  };
  const send = async (): Promise<"sent" | "failed"> => {
    const delivery = await deliverMessage(outgoing);
    try {
      await getDb().transaction(async (settleTx) => {
        const settled = await settleMessageTx(settleTx, outgoing, null, delivery);
        if (!settled) return;
        await recordAuditEvent(settleTx, {
          actorUserId: null,
          action: settled.status === "sent" ? "message.delivered" : "message.failed",
          outcome: "allowed",
          recordType: "message",
          recordId: messageId,
          details: {
            applicationId: settled.applicationId,
            kind: settled.kind,
            status: settled.status,
            attempts: settled.attempts,
            ...(settled.failure ? { failure: settled.failure } : {}),
            actor: "system",
          },
        });
      });
    } catch (error) {
      console.error("message.settle_failed", { messageId, ...errorFields(error) });
    }
    return delivery.ok ? "sent" : "failed";
  };
  return { messageId, send };
}
