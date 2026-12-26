// Changes a message that is set to send later: a new time, cancel, or send now.

import { recordAuditEvent } from "@/data/core/audit";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  batchRoleTx,
  cancelBatchTx,
  cancelHeldTx,
  rescheduleTx,
  sendNowTx,
  type Rescheduled,
} from "@/data/comms/messages/held-actions";
import { type HeldCancelled, type HeldBack, type ReleasedMessage } from "@/data/comms/messages/release";
import {
  CANCELLED_MESSAGE,
  ALREADY_SENT_MESSAGE,
  HELD_CHANGED_MESSAGE,
  MESSAGE_NOT_FOUND,
  SENDING_NOW_MESSAGE,
} from "@/data/comms/messages/refusals";
import { messageIdSchema, messageSchema } from "@/data/comms/messages/input";
import { messageHeldText, type MessageStatus } from "@/data/comms/model";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { type MessageSent, deliverAndSettle, settledByUser } from "./message-delivery";

/**
 * Epic 16, story 9: a new time for a message set to send later (also how a held one is released once its reason has
 * gone). Event `message.rescheduled`.
 */
export async function rescheduleMessage(actor: Actor | null, messageId: string, when: unknown, now: Date = new Date()): Promise<ActionResult<{ messageId: string; sendAfter: Date }>> {
  type Result = { messageId: string; sendAfter: Date };
  const refused = await permissionFirst<Result>(actor, "message.send", "message.rescheduled", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  const parsed = messageSchema.shape.sendLater.safeParse(when);
  if (!parsed.success || !parsed.data) return fail("invalid_input", "Choose a day and time.", { sendLater: "Choose a day and time." });
  const time = parsed.data;
  try {
    let gone: MessageStatus | null = null;
    const changed = await withAccess<Rescheduled | null>(
      actor,
      {
        permission: "message.send",
        action: "message.rescheduled",
        record: { type: "message", id: messageId },
        details: (m) => ({ applicationId: m.applicationId, roleId: m.roleId, kind: m.kind }),
      },
      async (tx) => {
        const result = await rescheduleTx(tx, messageId, time, now);
        if (result && "gone" in result) {
          gone = result.gone;
          return null;
        }
        if (result) await assertNotArchivedTx(tx, result.applicationId);
        return result;
      },
    );
    if (changed) return ok({ messageId, sendAfter: changed.sendAfter });
    return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone));
  } catch (error) {
    return hiringResult(error);
  }
}

/** E09-REQ-12: what a Cancel or Send now says when the message is no longer Scheduled. */
function notScheduledMessage(status: MessageStatus | null): string {
  if (status === "cancelled") return CANCELLED_MESSAGE;
  if (status === "sent") return ALREADY_SENT_MESSAGE;
  if (status === "sending") return SENDING_NOW_MESSAGE;
  return MESSAGE_NOT_FOUND;
}

export const cancelledDetails = (c: HeldCancelled) => ({ applicationId: c.applicationId, roleId: c.roleId, kind: c.kind, reason: c.reason });
export const heldDetails = (h: HeldBack) => ({ applicationId: h.applicationId, roleId: h.roleId, kind: h.kind, reason: h.reason });

/**
 * E09-REQ-12, 16: cancels a Scheduled message: it becomes Cancelled and is never sent. The sender or any
 * user with `message.send` may. A message that is no longer Scheduled is refused with what became of it
 * ("This message was already sent."), nothing changed. Event `message.cancelled` (ids, kind and reason).
 */
export async function cancelMessage(actor: Actor | null, messageId: string): Promise<ActionResult<{ messageId: string }>> {
  const refused = await permissionFirst<{ messageId: string }>(actor, "message.send", "message.cancelled", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let gone: MessageStatus | null | undefined;
    const cancelled = await withAccess<HeldCancelled | null>(
      actor,
      { permission: "message.send", action: "message.cancelled", record: { type: "message", id: messageId }, details: cancelledDetails },
      async (tx, a) => {
        const result = await cancelHeldTx(tx, messageId, a.userId);
        if (result?.kind === "cancelled") return result.cancelled;
        gone = result?.status ?? null;
        return null;
      },
    );
    if (cancelled) return ok({ messageId });
    return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone ?? null));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E09-REQ-13: sends a Scheduled message at once, through the same record, send and settle path as the tick
 * (the first of Send now, Cancel and the tick wins). A message whose candidate was archived or whose decision
 * changed during the hold is Cancelled instead (refused, with the reason). Event `message.sent_now`.
 */
export async function sendMessageNow(actor: Actor | null, messageId: string): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.sent_now", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let senderId = "";
    let gone: MessageStatus | null | undefined;
    let blocked: string | null = null;
    const released = await withAccess<ReleasedMessage | null>(
      actor,
      {
        permission: "message.send",
        action: "message.sent_now",
        record: { type: "message", id: messageId },
        details: (m) => ({ applicationId: m.applicationId, roleId: m.roleId, kind: m.kind, attempts: m.attempts }),
      },
      async (tx, a) => {
        senderId = a.userId;
        const result = await sendNowTx(tx, messageId);
        if (result?.kind === "released") return result.message;
        if (result?.kind === "cancelled") {
          blocked = HELD_CHANGED_MESSAGE;
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "message.cancelled",
            outcome: "allowed",
            recordType: "message",
            recordId: messageId,
            details: cancelledDetails(result.cancelled),
          });
          return null;
        }
        if (result?.kind === "held") {
          blocked = messageHeldText(result.held.reason);
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "message.held",
            outcome: "allowed",
            recordType: "message",
            recordId: messageId,
            details: heldDetails(result.held),
          });
          return null;
        }
        gone = result?.kind === "gone" ? result.status : null;
        return null;
      },
    );
    if (blocked) return fail("invalid_input", blocked);
    if (!released) return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone ?? null));
    return ok(await deliverAndSettle(released, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E09-REQ-16: Cancel all for a decision batch: every message of the batch that is still Scheduled becomes
 * Cancelled; one already sent stays sent. Event `message.batch_cancelled` on the role, with counts only.
 */
export async function cancelDecisionBatch(actor: Actor | null, batchId: string): Promise<ActionResult<{ cancelled: number; remaining: number }>> {
  const refused = await permissionFirst<{ cancelled: number; remaining: number }>(actor, "message.send", "message.batch_cancelled", { type: "role" });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(batchId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let roleId = "";
    const result = await withAccess<{ cancelled: HeldCancelled[]; remaining: number } | null>(
      actor,
      {
        permission: "message.send",
        action: "message.batch_cancelled",
        record: { type: "role", id: () => roleId },
        details: (r) => ({ roleId, batchId, cancelled: r.cancelled.length, remaining: r.remaining }),
      },
      async (tx, a) => {
        roleId = (await batchRoleTx(tx, batchId)) ?? "";
        if (!roleId) return null;
        const result = await cancelBatchTx(tx, batchId, a.userId);
        // One event per message, as a single Cancel writes.
        for (const c of result?.cancelled ?? []) {
          await recordAuditEvent(tx, { actorUserId: a.userId, action: "message.cancelled", outcome: "allowed", recordType: "message", recordId: c.messageId, details: { ...cancelledDetails(c), batchId } });
        }
        return result;
      },
    );
    if (!result) return fail("not_found", MESSAGE_NOT_FOUND);
    return ok({ cancelled: result.cancelled.length, remaining: result.remaining });
  } catch (error) {
    return hiringResult(error);
  }
}
