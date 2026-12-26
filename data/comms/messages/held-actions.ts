// What a person can do with a held message: send it now, give it a new time, or cancel it.

import { and, asc, eq } from "drizzle-orm";
import * as z from "zod";
import { HiringInputError } from "@/data/hiring/errors";
import { appendHistoryTx } from "@/data/hiring/history";
import * as hiring from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import { messageHeldText, type MessageKind, type MessageStatus } from "../model";
import * as schema from "../schema";
import { type SendLaterTime } from "../send-later";
import { type ReleasedMessage, type HeldCancelled, type HeldBack, lockHeldTx, settleHeldTx, heldBlock } from "./release";
import { messageIdSchema, sendLaterTime } from "./input";
import { NOT_SEND_LATER_MESSAGE } from "./refusals";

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
