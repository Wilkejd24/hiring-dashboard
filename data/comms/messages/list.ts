// Every message on an application, as the profile shows it.

import { asc, desc, eq, sql } from "drizzle-orm";
import { person, user } from "@/data/core/schema";
import { applicationIdSchema } from "@/data/hiring/candidates";
import * as hiring from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import {
  retryRule,
  sameAddress,
  STALE_SENDING_MS,
  type MessageDelivery,
  type MessageCancelReason,
  type MessageFailure,
  type MessageHeldReason,
  type MessageKind,
  type MessageStatus,
} from "../model";
import * as schema from "../schema";
import { isToldTx } from "../told";
import { type RetryBlock, retryBlock } from "./retry";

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
   * E05-REQ-43: a Failed or stale-Sending message not sent again because the address changed, or (a decision one) the
   * candidate was told, the decision changed, or there is no decision now; null otherwise (and for a fresh Sending or Sent message).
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
    ? await tx.select({ decidedAt: hiring.application.decidedAt, noMessageAt: hiring.application.noMessageAt }).from(hiring.application).where(eq(hiring.application.id, applicationId))
    : [];
  const told = decisions ? await isToldTx(tx, applicationId, now) : false;
  const [who] = rows.some((r) => r.status !== "sent")
    ? await tx.select({ email: person.email }).from(hiring.application).innerJoin(person, eq(person.id, hiring.application.personId)).where(eq(hiring.application.id, applicationId))
    : [];
  const files = rows.length
    ? await tx
        .select({ messageId: schema.messageAttachment.messageId, fileName: schema.messageAttachment.fileName, sizeBytes: schema.messageAttachment.sizeBytes })
        .from(schema.messageAttachment)
        .innerJoin(schema.message, eq(schema.message.id, schema.messageAttachment.messageId))
        .where(eq(schema.message.applicationId, applicationId))
        .orderBy(asc(schema.messageAttachment.position))
    : [];
  return rows.map(({ updatedAt, ...r }) => {
    const rule = retryRule(r.status, updatedAt, r.scheduledFor ?? r.createdAt, now, r.failure);
    // Only a message that could otherwise go again (Failed, or Sending 10 minutes or more) says why it won't.
    const moved = !sameAddress(who?.email ?? null, r.toEmail) ? ("address_changed" as const) : null;
    const blocked = rule === "none" ? null : (retryBlock(r.kind, r.createdAt, app?.decidedAt ?? null, told, app?.noMessageAt ?? null) ?? (r.redacted ? null : moved));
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
