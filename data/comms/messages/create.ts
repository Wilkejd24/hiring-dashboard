// Records a person's message before anything is sent.

import { eq } from "drizzle-orm";
import { HiringInputError } from "@/data/hiring/errors";
import { type Tx } from "@/data/platform/db";
import { type EmailAttachment } from "@/data/platform/email";
import { signalHeldMessage } from "@/data/platform/release-signal";
import { unfilledFillIns } from "../fill-ins";
import { type MessageKind, type MessageStatus } from "../model";
import { resolveAttachmentsTx } from "../attachments";
import { replyAddressTx } from "../inbound";
import { CHOSE_NOTHING, lockNoMessageTx } from "../no-message";
import * as schema from "../schema";
import { type MessageInput, messageHoldMs, sendLaterTime } from "./input";
import { recipientTx, senderTx } from "./recipient";
import { NO_EMAIL_MESSAGE, TEMPLATE_NOT_FOUND, MESSAGE_NOT_FOUND } from "./refusals";
import { activeTemplateTx } from "./templates";

/**
 * Messages to applicants (E05-REQ-01..17, AD-24..27). Each `…Tx` operation
 * takes an open transaction and checks no app-role permission: callers reach
 * them through `data/access/messages.ts`. `deliverMessage` is the one step
 * that runs outside a transaction (AD-25): record first, send, then settle.
 */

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
  // Nothing goes to someone chosen to be sent nothing, from a screen that did not know it.
  if (input.kind === "decision" && !input.afterAll && (await lockNoMessageTx(tx, applicationId))) throw new HiringInputError("invalid_input", CHOSE_NOTHING);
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
