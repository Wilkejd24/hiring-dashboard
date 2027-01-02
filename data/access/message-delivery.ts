// Sends a recorded message and records what became of it, for every path that sends one.

import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { type OutgoingMessage } from "@/data/comms/messages/create";
import { deliverMessage, settleMessageTx, type SettledMessage } from "@/data/comms/messages/send-and-settle";
import { type MessageStatus } from "@/data/comms/model";
import { getDb } from "@/data/platform/db";
import { type Tx } from "./index";

/** `unsure`: Failed with no answer from the service, so it may have arrived. `sendAfter`: story 9.4 (E09-REQ-11), when a Scheduled message goes out; null for every other status. */
export type MessageSent = { messageId: string; status: MessageStatus; sendAfter?: Date | null; unsure?: true };

/** AD-25 steps 2 and 3: sends outside any transaction, then settles in its own transaction. */
export async function deliverAndSettle(
  message: OutgoingMessage,
  record: (tx: Tx, settled: SettledMessage) => Promise<void>,
  historyActorUserId: string | null,
): Promise<MessageSent> {
  const delivery = await deliverMessage(message);
  try {
    const settled = await getDb().transaction(async (tx) => {
      const result = await settleMessageTx(tx, message, historyActorUserId, delivery);
      if (result) await record(tx, result);
      return result;
    });
    // Null: another attempt settled it first; report what was delivered here.
    const status = settled?.status ?? (delivery.ok ? "sent" : "failed");
    return { messageId: message.messageId, status, ...((settled ? settled.failure : !delivery.ok && delivery.failure) === "unreachable" ? { unsure: true as const } : {}) };
  } catch (error) {
    // The send happened (or failed) but could not be recorded: it stays Sending and can be
    // retried after 10 minutes; the idempotency key keeps a delivered message from going twice.
    console.error("message.settle_failed", { messageId: message.messageId, ...errorFields(error) });
    return { messageId: message.messageId, status: "sending" };
  }
}

export function settledDetails(s: SettledMessage) {
  return { applicationId: s.applicationId, kind: s.kind, status: s.status, attempts: s.attempts, ...(s.failure ? { failure: s.failure } : {}) };
}

/**
 * Step 3's event, as the user who sent: `message.delivered` or `message.failed`.
 * Not permission-gated (AD-25): it settles a send the user was allowed to start,
 * so a demotion between the steps never leaves a delivered message Sending.
 */
export function settledByUser(userId: string) {
  return async (tx: Tx, s: SettledMessage) => {
    await recordAuditEvent(tx, {
      actorUserId: userId,
      action: s.status === "sent" ? "message.delivered" : "message.failed",
      outcome: "allowed",
      recordType: "message",
      recordId: s.messageId,
      details: settledDetails(s),
    });
  };
}

/** The email service allows about 2 requests a second: each send starts at least this long after the previous one started. */
export const DECISION_SEND_INTERVAL_MS = 500;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
