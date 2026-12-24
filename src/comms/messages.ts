import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { recordAuditEvent } from "@/src/core/audit";
import { errorFields } from "@/src/core/log";
import { document, person, user } from "@/src/core/schema";
import { can } from "@/src/identity/permissions";
import { accessColumns } from "@/src/identity/who-can";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError } from "@/src/hiring/errors";
import { appendHistoryTx } from "@/src/hiring/history";
import * as hiring from "@/src/hiring/schema";
import { getDb, type Tx } from "@/src/platform/db";
import { EmailRefusedError, sendEmail, type EmailAttachment } from "@/src/platform/email";
import { signalHeldMessage } from "@/src/platform/release-signal";
import { messageEmail } from "./email-body";
import { fillInValues, fillTemplate, unfilledFillIns } from "./fill-ins";
import {
  BODY_MAX_LENGTH,
  MESSAGE_HOLD_MS,
  messageHeldText,
  retryRule,
  sendableMessageKinds,
  STALE_SENDING_MS,
  SUBJECT_MAX_LENGTH,
  systemMessageKinds,
  type MessageDelivery,
  type MessageCancelReason,
  type MessageFailure,
  type MessageHeldReason,
  type MessageKind,
  type MessageStatus,
  type SendableMessageKind,
  type SystemMessageKind,
} from "./model";
import { MAX_ATTACHMENTS, TOO_MANY_ATTACHMENTS, attachmentSources } from "./attachment-limits";
import { loadAttachments, resolveAttachmentsTx } from "./attachments";
import { replyAddressTx } from "./inbound";
import * as schema from "./schema";
import { sendLaterInstant, type SendLaterTime } from "./send-later";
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
  /** Epic 16, story 9: files to send with it, from this application's documents or the company files. */
  attachments: z
    .array(z.object({ source: z.enum(attachmentSources), id: z.uuid() }), { error: "Reload the page and try again." })
    .max(MAX_ATTACHMENTS, { error: TOO_MANY_ATTACHMENTS })
    .optional(),
  /** Epic 16, story 9: a day and time in church time; absent sends it after the 5-minute undo window. */
  sendLater: z.object({ date: z.string(), time: z.string() }, { error: "Choose a day and time." }).nullish(),
});
export type MessageInput = z.infer<typeof messageSchema>;


/**
 * E09-REQ-11: the undo window. 5 minutes; a development or test run may shorten it with MESSAGE_HOLD_SECONDS
 * (0 sends at once, as before story 9.4). A production build ignores the variable, so the hold cannot be turned off there.
 */
export function messageHoldMs(env: Record<string, string | undefined> = process.env): number {
  if (env.NODE_ENV === "production") return MESSAGE_HOLD_MS;
  const raw = env.MESSAGE_HOLD_SECONDS;
  if (raw === undefined || raw.trim() === "") return MESSAGE_HOLD_MS;
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600 ? seconds * 1000 : MESSAGE_HOLD_MS;
}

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
/** Epic 16: a message is not sent again without the files it carried. */
export const REMOVED_FILE_RETRY_MESSAGE = "A file attached to this message was removed. Send a new message instead.";
/** E09-REQ-12, 13: a Scheduled message that is no longer Scheduled. */
export const CANCELLED_MESSAGE = "This message was cancelled.";
export const WAITING_MESSAGE = "This message is waiting to be sent. Cancel it or use Send now.";
export const SENDING_NOW_MESSAGE = "This message is already on its way.";
/** E09-REQ-13: Send now refused because the application changed during the hold (the message is cancelled). */
export const HELD_CHANGED_MESSAGE = "Not sent: the candidate or the decision changed since this message was written.";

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
  /** Story 9.4 (E09-REQ-11): when the hold ends, or null when this message goes to the email service at once. */
  sendAfter?: Date | null;
  /** Epic 14: sent with the email, never stored (so a retry has none: `interview` messages are not retried). */
  attachments?: EmailAttachment[];
  /** Epic 16: how many recorded files (`message_attachment`) are read and sent with it. */
  files?: number;
  /** Epic 16: the time picked for a message set to send later. */
  scheduledFor?: Date | null;
};

/** The same dialog's Send arrived again: nothing new is recorded or sent. */
export type AlreadyRecorded = { alreadyRecorded: true; messageId: string; status: MessageStatus };

/** The staff member sending a message; Reply-To is their address (E05-REQ-08). */
export type MessageSender = { userId: string };

/**
 * A stored Reply-To can be a staff member's own address. Story 19.1: asked again
 * when the message goes, so a candidate is never invited to write to someone who
 * has since lost `candidate.view`.
 */
async function replyToNowTx(tx: Tx, replyTo: string | null): Promise<string | null> {
  if (!replyTo) return null;
  const [owner] = await tx.select(accessColumns).from(user).where(eq(user.email, replyTo));
  if (!owner || can(owner, "candidate.view")) return replyTo;
  return process.env.EMAIL_REPLY_TO?.trim() || null;
}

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
  options: { holdMs?: number; batchId?: string | null; now?: Date } = {},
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
  // Epic 16, story 3: with receiving set up, replies come back to a private address and land on the profile.
  const replyTo = (await replyAddressTx(tx, applicationId, sender.userId)) ?? (await senderTx(tx, sender.userId)).email;
  const now = options.now ?? new Date();
  // E09-REQ-11: a person's message is held as Scheduled; hold 0 (development and tests only) records it as Sending.
  const holdMs = options.holdMs ?? messageHoldMs();
  const scheduledFor = input.sendLater ? sendLaterTime(input.sendLater, now) : null;
  const sendAfter = scheduledFor ?? (holdMs > 0 ? new Date(now.getTime() + holdMs) : null);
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
    status: sendAfter ? "scheduled" : "sending",
    sendAfter,
    scheduledFor,
    batchId: options.batchId ?? null,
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
  const files = input.attachments?.length ? await resolveAttachmentsTx(tx, applicationId, input.attachments) : [];
  if (files.length > 0) await tx.insert(schema.messageAttachment).values(files.map((f) => ({ messageId, ...f })));
  // Tells the one-minute tick, without the database, that a held message is due at `sendAfter` (release-signal.ts).
  // A send-later time needs no signal: the tick's quarter-hour run covers it (send-later.ts), and a far-off time
  // written there would keep the database awake until then.
  if (sendAfter && !scheduledFor) await signalHeldMessage(sendAfter);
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
    sendAfter,
    scheduledFor,
    files: files.length,
  };
}

function sendLaterTime(input: SendLaterTime, now: Date): Date {
  const result = sendLaterInstant(input, now);
  if (!result.ok) throw new HiringInputError("invalid_input", result.message, { sendLater: result.message });
  return result.at;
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
    const attachments = message.files ? await loadAttachments(message.messageId) : message.attachments;
    const sent = await sendEmail({ ...email, idempotencyKey: message.idempotencyKey, ...(attachments?.length ? { attachments } : {}) });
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


/*
 * The undo window (story 9.4, E09-REQ-11..17, arch-epic AD-E9-2, AD-E9-3). Every change out of `scheduled` is one
 * guarded update inside a transaction that holds the row lock, so the tick, Send now and Cancel can't both win.
 */

/** A message that left `scheduled` as Sending: handed to the caller to deliver, outside any transaction (AD-25). */
export type ReleasedMessage = OutgoingMessage & { sentBy: string | null };

export type HeldCancelled = { messageId: string; applicationId: string; roleId: string; kind: MessageKind; reason: MessageCancelReason; batchId: string | null };

/** Epic 16: a send-later message found not fit to send: it stays Scheduled, with the reason. */
export type HeldBack = { messageId: string; applicationId: string; roleId: string; kind: MessageKind; reason: MessageHeldReason };

/** What `claimHeldTx` found for each message it looked at. */
export type ClaimOutcome = { released: ReleasedMessage[]; cancelled: HeldCancelled[]; held: HeldBack[] };

type HeldRow = {
  id: string;
  applicationId: string;
  roleId: string;
  templateId: string | null;
  kind: MessageKind;
  toEmail: string;
  replyTo: string | null;
  subject: string;
  body: string;
  attempts: number;
  idempotencyKey: string;
  sentBy: string | null;
  createdAt: Date;
  batchId: string | null;
  decidedAt: Date | null;
  archivedAt: Date | null;
  reopenedSince: boolean;
  scheduledFor: Date | null;
  heldReason: string | null;
  currentEmail: string | null;
  files: number;
  missingFiles: number;
};

/**
 * Why a held message must not go out after all, or null. The candidate was archived (story 6.11: no messages to
 * an archived candidate), an attached file was removed, or a decision message's decision changed during the hold:
 * made again, or reopened. A message set to send later (Epic 16) has longer to go stale, so it is also held when the
 * outcome changed under any other message, the candidate was already told, or the address changed.
 */
async function heldBlock(tx: Tx, row: HeldRow, now: Date): Promise<MessageHeldReason | null> {
  if (row.archivedAt) return "archived";
  const decidedSince = row.decidedAt !== null && row.decidedAt.getTime() > row.createdAt.getTime();
  if (row.kind === "decision") {
    if (decidedSince) return "decision_changed";
    if (row.reopenedSince || (row.scheduledFor && !row.decidedAt)) return "no_decision";
    if (row.scheduledFor && (await isToldTx(tx, row.applicationId, now))) return "already_told";
  } else if (row.scheduledFor && (decidedSince || row.reopenedSince)) {
    return "outcome_changed";
  }
  if (row.scheduledFor && row.currentEmail !== row.toEmail) return "address_changed";
  return row.missingFiles > 0 ? "file_removed" : null;
}

const attachmentCount = sql<number>`(select count(*)::int from ${schema.messageAttachment} a where a.message_id = ${schema.message.id})`;
const missingAttachmentCount = sql<number>`(select count(*)::int from ${schema.messageAttachment} a
  left join ${document} d on d.id = a.document_id
  left join ${hiring.companyFile} c on c.id = a.company_file_id
  where a.message_id = ${schema.message.id} and (d.removed_at is not null or c.removed_at is not null))`;

/** The held rows matching `where`, oldest due first, locked; a row another transaction holds is skipped. */
async function lockHeldTx(tx: Tx, where: ReturnType<typeof and>, limit: number): Promise<HeldRow[]> {
  return tx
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
      attempts: schema.message.attempts,
      idempotencyKey: schema.message.idempotencyKey,
      sentBy: schema.message.sentBy,
      createdAt: schema.message.createdAt,
      batchId: schema.message.batchId,
      decidedAt: hiring.application.decidedAt,
      archivedAt: person.archivedAt,
      reopenedSince: sql<boolean>`exists (select 1 from ${hiring.applicationHistory} h where h.application_id = ${schema.message.applicationId} and h.kind = 'reopened' and h.occurred_at > ${schema.message.createdAt})`,
      scheduledFor: schema.message.scheduledFor,
      heldReason: schema.message.heldReason,
      currentEmail: person.email,
      files: attachmentCount,
      missingFiles: missingAttachmentCount,
    })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(where)
    .orderBy(asc(schema.message.sendAfter), asc(schema.message.id))
    .limit(limit)
    // Also the application and person rows, as archive and reopen lock them: a change in flight is waited out (skipped to the next tick), never raced.
    .for("update", { skipLocked: true });
}

/**
 * Moves each locked held row on: Sending for delivery, or, when its application changed, Cancelled with the reason
 * (the 5-minute window) or held with the reason (a send-later message, which stays Scheduled).
 */
async function settleHeldTx(tx: Tx, rows: HeldRow[], now: Date): Promise<ClaimOutcome> {
  const released: ReleasedMessage[] = [];
  const cancelled: HeldCancelled[] = [];
  const held: HeldBack[] = [];
  for (const row of rows) {
    const block = await heldBlock(tx, row, now);
    if (block && row.scheduledFor) {
      await tx
        .update(schema.message)
        .set({ heldReason: block, updatedAt: now })
        .where(and(eq(schema.message.id, row.id), eq(schema.message.status, "scheduled")));
      held.push({ messageId: row.id, applicationId: row.applicationId, roleId: row.roleId, kind: row.kind, reason: block });
      continue;
    }
    if (block) {
      // Without a send-later time only these reasons can arise.
      const reason = block as Exclude<MessageCancelReason, "sender">;
      await tx
        .update(schema.message)
        .set({ status: "cancelled", sendAfter: null, cancelReason: reason, updatedAt: now })
        .where(and(eq(schema.message.id, row.id), eq(schema.message.status, "scheduled")));
      cancelled.push({ messageId: row.id, applicationId: row.applicationId, roleId: row.roleId, kind: row.kind, reason, batchId: row.batchId });
      // E09-REQ-12, AD-E9-4: the timeline says it (the dashboard cancelled it; the kind, never the text).
      await appendHistoryTx(tx, { applicationId: row.applicationId, actorUserId: null, kind: "message_cancelled", toValue: row.kind, subjectId: row.id });
      continue;
    }
    const [claimed] = await tx
      .update(schema.message)
      // `scheduled_for` becomes the moment it left: the safe-retry window counts from the first use of the key.
      .set({ status: "sending", sendAfter: null, heldReason: null, scheduledFor: row.scheduledFor ? now : null, updatedAt: now })
      .where(and(eq(schema.message.id, row.id), eq(schema.message.status, "scheduled")))
      .returning({ id: schema.message.id });
    if (!claimed) continue;
    released.push({
      messageId: row.id,
      applicationId: row.applicationId,
      roleId: row.roleId,
      templateId: row.templateId,
      kind: row.kind,
      toEmail: row.toEmail,
      replyTo: await replyToNowTx(tx, row.replyTo),
      subject: row.subject,
      body: row.body,
      attempts: row.attempts,
      idempotencyKey: row.idempotencyKey,
      sentBy: row.sentBy,
      files: row.files,
    });
  }
  return { released, cancelled, held };
}

/**
 * E09-REQ-11, 17: claims up to `limit` messages whose hold has ended (the one-minute tick). Each moves from
 * Scheduled to Sending in this transaction; a message not Scheduled any more, or locked by a Cancel or Send now
 * in flight, is left alone, so a second run claims nothing twice. A held message whose application changed
 * is Cancelled instead. The caller delivers the released ones after the transaction commits.
 */
export async function claimDueMessagesTx(tx: Tx, now: Date, limit: number): Promise<ClaimOutcome> {
  const rows = await lockHeldTx(tx, and(eq(schema.message.status, "scheduled"), isNull(schema.message.heldReason), lte(schema.message.sendAfter, now)), limit);
  return settleHeldTx(tx, rows, now);
}

export type SendNowResult =
  | { kind: "released"; message: ReleasedMessage }
  | { kind: "cancelled"; cancelled: HeldCancelled }
  | { kind: "held"; held: HeldBack }
  | { kind: "gone"; status: MessageStatus | null };

/**
 * E09-REQ-13: sends a Scheduled message at once. Only the first of Send now, Cancel and the tick wins; for any
 * other message state the answer is `gone` with the status it has (null: unknown id or locked by a competitor).
 */
export async function sendNowTx(tx: Tx, messageId: string, now: Date = new Date()): Promise<SendNowResult | null> {
  if (!messageIdSchema.safeParse(messageId).success) return null;
  const rows = await lockHeldTx(tx, and(eq(schema.message.id, messageId), eq(schema.message.status, "scheduled")), 1);
  if (rows.length === 0) {
    const [existing] = await tx.select({ status: schema.message.status }).from(schema.message).where(eq(schema.message.id, messageId));
    // Still Scheduled but locked: the tick or another Send now has it and is sending it.
    return existing ? { kind: "gone", status: existing.status === "scheduled" ? "sending" : existing.status } : null;
  }
  const outcome = await settleHeldTx(tx, rows, now);
  if (outcome.cancelled[0]) return { kind: "cancelled", cancelled: outcome.cancelled[0] };
  if (outcome.held[0]) return { kind: "held", held: outcome.held[0] };
  if (outcome.released[0]) return { kind: "released", message: outcome.released[0] };
  return { kind: "gone", status: null };
}

export const NOT_SEND_LATER_MESSAGE = "This message has no send time to change. Cancel it or use Send now.";

export type Rescheduled = { messageId: string; applicationId: string; roleId: string; kind: MessageKind; sendAfter: Date };

/**
 * Epic 16, story 9: a new time for a send-later message. Refused while the reason it can't be sent still applies
 * (the message is unchanged); otherwise a held message is waiting again. Null when unknown.
 */
export async function rescheduleTx(tx: Tx, messageId: string, when: SendLaterTime, now: Date = new Date()): Promise<Rescheduled | { gone: MessageStatus } | null> {
  if (!messageIdSchema.safeParse(messageId).success) return null;
  const at = sendLaterTime(when, now);
  const [row] = await lockHeldTx(tx, and(eq(schema.message.id, messageId), eq(schema.message.status, "scheduled")), 1);
  if (!row) {
    const [existing] = await tx.select({ status: schema.message.status }).from(schema.message).where(eq(schema.message.id, messageId));
    return existing ? { gone: existing.status === "scheduled" ? "sending" : existing.status } : null;
  }
  if (!row.scheduledFor) throw new HiringInputError("invalid_input", NOT_SEND_LATER_MESSAGE);
  const block = await heldBlock(tx, row, now);
  if (block) throw new HiringInputError("invalid_input", messageHeldText(block));
  await tx.update(schema.message).set({ sendAfter: at, scheduledFor: at, heldReason: null, updatedAt: now }).where(eq(schema.message.id, messageId));
  return { messageId, applicationId: row.applicationId, roleId: row.roleId, kind: row.kind, sendAfter: at };
}

export type CancelResult = { kind: "cancelled"; cancelled: HeldCancelled } | { kind: "gone"; status: MessageStatus | null };

/**
 * E09-REQ-12, 16: cancels the Scheduled messages among `ids` (a single message, or a batch's). A message
 * that is not Scheduled any more is reported with its status, never changed. Never sends.
 */
export async function cancelHeldTx(tx: Tx, messageId: string, byUserId: string): Promise<CancelResult | null> {
  if (!messageIdSchema.safeParse(messageId).success) return null;
  const now = new Date();
  const [row] = await tx
    .update(schema.message)
    .set({ status: "cancelled", sendAfter: null, heldReason: null, cancelledBy: byUserId, cancelReason: "sender", updatedAt: now })
    .where(and(eq(schema.message.id, messageId), eq(schema.message.status, "scheduled")))
    .returning({ id: schema.message.id, applicationId: schema.message.applicationId, kind: schema.message.kind, batchId: schema.message.batchId });
  if (!row) {
    const [existing] = await tx.select({ status: schema.message.status }).from(schema.message).where(eq(schema.message.id, messageId));
    return existing ? { kind: "gone", status: existing.status } : null;
  }
  const [app] = await tx.select({ roleId: hiring.application.roleId }).from(hiring.application).where(eq(hiring.application.id, row.applicationId));
  await appendHistoryTx(tx, { applicationId: row.applicationId, actorUserId: byUserId, kind: "message_cancelled", toValue: row.kind, subjectId: row.id });
  return { kind: "cancelled", cancelled: { messageId: row.id, applicationId: row.applicationId, roleId: app.roleId, kind: row.kind, reason: "sender", batchId: row.batchId } };
}

/** E09-REQ-16: Cancel all: every still-Scheduled message of a decision batch, with the role they were sent from. */
export async function cancelBatchTx(tx: Tx, batchId: string, byUserId: string): Promise<{ cancelled: HeldCancelled[]; remaining: number } | null> {
  if (!z.uuid().safeParse(batchId).success) return null;
  const ids = await tx
    .select({ id: schema.message.id })
    .from(schema.message)
    .where(and(eq(schema.message.batchId, batchId), eq(schema.message.status, "scheduled")))
    .orderBy(asc(schema.message.id));
  const cancelled: HeldCancelled[] = [];
  for (const { id } of ids) {
    const result = await cancelHeldTx(tx, id, byUserId);
    if (result?.kind === "cancelled") cancelled.push(result.cancelled);
  }
  return { cancelled, remaining: ids.length - cancelled.length };
}

/**
 * Story 9.4: whether the batch exists at all (any status), and the role it belongs to; null when no message has this batch id.
 */
export async function batchRoleTx(tx: Tx, batchId: string): Promise<string | null> {
  if (!z.uuid().safeParse(batchId).success) return null;
  const [row] = await tx
    .select({ roleId: hiring.application.roleId })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .where(eq(schema.message.batchId, batchId))
    .limit(1);
  return row?.roleId ?? null;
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
      scheduledFor: schema.message.scheduledFor,
      files: attachmentCount,
      missingFiles: missingAttachmentCount,
    })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    .where(eq(schema.message.id, messageId))
    // The application too: a decision retry and a batch send for it wait for each other.
    .for("update");
  if (!found) return null;
  if (found.status === "sent") throw new HiringInputError("invalid_input", ALREADY_SENT_MESSAGE);
  if (found.redacted || found.kind === "interview") throw new HiringInputError("invalid_input", REDACTED_RETRY_MESSAGE);
  if (found.kind === "decision") {
    const block = retryBlock(found.kind, found.createdAt, found.decidedAt, await isToldTx(tx, found.applicationId, now));
    if (block === "no_decision") throw new HiringInputError("invalid_input", NO_DECISION_RETRY_MESSAGE);
    if (block === "decision_changed") throw new HiringInputError("invalid_input", DECISION_CHANGED_RETRY_MESSAGE);
    if (block === "told") throw new HiringInputError("invalid_input", ALREADY_TOLD_RETRY_MESSAGE);
  }
  if (found.missingFiles > 0) throw new HiringInputError("invalid_input", REMOVED_FILE_RETRY_MESSAGE);
  const rule = retryRule(found.status, found.updatedAt, found.scheduledFor ?? found.createdAt, now);
  if (found.status === "cancelled") throw new HiringInputError("invalid_input", CANCELLED_MESSAGE);
  if (found.status === "scheduled") throw new HiringInputError("invalid_input", WAITING_MESSAGE);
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
  /** Story 9.4 (E09-REQ-11): while Scheduled, when the hold ends and the message goes to the email service. */
  sendAfter: Date | null;
  /** Story 9.4 (E09-REQ-16): the decision batch it was sent in, for Cancel all. */
  batchId: string | null;
  /** Story 9.4 (E09-REQ-12): while Cancelled, who cancelled it (null when the dashboard did) and why. */
  cancelledByName: string | null;
  cancelReason: MessageCancelReason | null;
  /** Epic 16, story 9: while Scheduled, the time a person picked (null for the 5-minute window). */
  scheduledFor: Date | null;
  /** Why a send-later message was not sent at its time; null while it is waiting. */
  heldReason: MessageHeldReason | null;
  /** The files it was recorded with, as sent. */
  attachments: { fileName: string; sizeBytes: number }[];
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
      sendAfter: schema.message.sendAfter,
      batchId: schema.message.batchId,
      cancelReason: schema.message.cancelReason,
      scheduledFor: schema.message.scheduledFor,
      heldReason: schema.message.heldReason,
      cancelledByName: sql<string | null>`(select u.name from "user" u where u.id = ${schema.message.cancelledBy})`,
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
  const files = rows.length
    ? await tx
        .select({ messageId: schema.messageAttachment.messageId, fileName: schema.messageAttachment.fileName, sizeBytes: schema.messageAttachment.sizeBytes })
        .from(schema.messageAttachment)
        .innerJoin(schema.message, eq(schema.message.id, schema.messageAttachment.messageId))
        .where(eq(schema.message.applicationId, applicationId))
        .orderBy(asc(schema.messageAttachment.position))
    : [];
  return rows.map(({ updatedAt, ...r }) => {
    const rule = retryRule(r.status, updatedAt, r.scheduledFor ?? r.createdAt, now);
    // Only a message that could otherwise go again (Failed, or Sending 10 minutes or more) says why it won't.
    const blocked = rule === "none" ? null : retryBlock(r.kind, r.createdAt, app?.decidedAt ?? null, told);
    return {
      ...r,
      failure: r.failure as MessageFailure | null,
      delivery: r.delivery as MessageDelivery | null,
      cancelReason: r.cancelReason as MessageCancelReason | null,
      heldReason: r.heldReason as MessageHeldReason | null,
      scheduledFor: r.status === "scheduled" ? r.scheduledFor : null,
      attachments: files.filter((f) => f.messageId === r.id).map(({ fileName, sizeBytes }) => ({ fileName, sizeBytes })),
      // Epic 14: an `interview` message is never sent again from its row (its `.ics` is not stored); Change does that.
      retryable: !r.redacted && r.kind !== "interview" && !blocked && rule === "retry",
      resendable: !r.redacted && r.kind !== "interview" && !blocked && rule === "confirm",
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
  /** Epic 14: Reply-To for this send, in place of EMAIL_REPLY_TO (the scheduler's address on an interview booking). */
  replyTo?: string | null;
  /** Epic 14: files sent with the email and never stored (an interview's `invite.ics`). */
  attachments?: EmailAttachment[];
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
  // A caller's own Reply-To (an interview's scheduler) stands; otherwise replies go to the profile when set up.
  const replyTo =
    input.replyTo === undefined
      ? ((await replyAddressTx(tx, input.applicationId, null)) ?? (process.env.EMAIL_REPLY_TO?.trim() || null))
      : await replyToNowTx(tx, input.replyTo);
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
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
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
