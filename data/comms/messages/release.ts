// Takes a held message out of its undo window: on to sending, or cancelled or held back with the reason.

import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import { appendHistoryTx } from "@/data/hiring/history";
import * as hiring from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import { sameAddress, type MessageCancelReason, type MessageHeldReason, type MessageKind } from "../model";
import * as schema from "../schema";
import { isToldTx } from "../told";
import type { OutgoingMessage } from "./create";
import { attachmentCount, missingAttachmentCount } from "./attachment-counts";
import { replyToNowTx } from "./recipient";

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
  noMessageAt: Date | null;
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
 * made again, or reopened. The person's email address changed: it never goes to the old one. A message set to send
 * later (Epic 16) has longer to go stale, so it is also held when the outcome changed under any other message, or the
 * candidate was already told.
 */
export async function heldBlock(tx: Tx, row: HeldRow, now: Date): Promise<MessageHeldReason | null> {
  if (row.archivedAt) return "archived";
  const decidedSince = row.decidedAt !== null && row.decidedAt.getTime() > row.createdAt.getTime();
  if (row.kind === "decision") {
    if (decidedSince) return "decision_changed";
    if (row.reopenedSince || (row.scheduledFor && !row.decidedAt)) return "no_decision";
    // Chosen to be sent nothing since this was written.
    if (row.noMessageAt && row.noMessageAt.getTime() >= row.createdAt.getTime()) return "no_message_chosen";
    if (row.scheduledFor && (await isToldTx(tx, row.applicationId, now))) return "already_told";
  } else if (row.scheduledFor && (decidedSince || row.reopenedSince)) {
    return "outcome_changed";
  }
  if (!sameAddress(row.currentEmail, row.toEmail)) return "address_changed";
  return row.missingFiles > 0 ? "file_removed" : null;
}

/** The held rows matching `where`, oldest due first, locked; a row another transaction holds is skipped. */
export async function lockHeldTx(tx: Tx, where: ReturnType<typeof and>, limit: number): Promise<HeldRow[]> {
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
      noMessageAt: hiring.application.noMessageAt,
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
export async function settleHeldTx(tx: Tx, rows: HeldRow[], now: Date): Promise<ClaimOutcome> {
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
