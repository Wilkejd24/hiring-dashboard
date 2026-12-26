// The one-minute job that sends the held messages that are due.

import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { claimDueMessagesTx } from "@/data/comms/messages/release";
import { type SettledMessage } from "@/data/comms/messages/send-and-settle";
import { signalHeldMessage } from "@/data/platform/release-signal";
import { getDb } from "@/data/platform/db";
import { COMMS_ACTOR, recordSystemEvent, type Tx } from "./index";
import { DECISION_SEND_INTERVAL_MS, sleep, settledDetails, deliverAndSettle } from "./message-delivery";
import { cancelledDetails, heldDetails } from "./message-held";

/** The result of one tick of the release job: counts only (E09-REQ-26). */
export type MessageReleaseRun = { released: number; failed: number; cancelled: number };

/** At most this many held messages go out in one tick (about 8 seconds of pacing); the rest wait for the next one, a minute later. */
export const RELEASE_LIMIT = 15;

/**
 * E09-REQ-11, 17 (AD-E9-1..3): the one-minute tick. Claims the messages whose hold ended (Scheduled to
 * Sending in one transaction, each at most once however many ticks overlap), then delivers and settles each
 * outside any transaction, 500 ms apart like the batch. A message whose candidate was archived, or whose
 * decision changed, during the hold is Cancelled instead. Events: `message.delivered` or `message.failed` as the
 * sender (with `released: true`), `message.cancelled`, and one `message_release.run` with counts when anything
 * happened. A failure on one message never stops the rest.
 */
export async function runMessageRelease(
  now: Date = new Date(),
  options: { intervalMs?: number; limit?: number } = {},
): Promise<MessageReleaseRun> {
  const intervalMs = options.intervalMs ?? DECISION_SEND_INTERVAL_MS;
  const run: MessageReleaseRun = { released: 0, failed: 0, cancelled: 0 };
  const claimed = await getDb().transaction(async (tx) => {
    const outcome = await claimDueMessagesTx(tx, now, options.limit ?? RELEASE_LIMIT);
    for (const c of outcome.cancelled) {
      await recordSystemEvent(tx, COMMS_ACTOR, { action: "message.cancelled", record: { type: "message", id: c.messageId }, details: cancelledDetails(c) });
    }
    for (const h of outcome.held) {
      await recordSystemEvent(tx, COMMS_ACTOR, { action: "message.held", record: { type: "message", id: h.messageId }, details: heldDetails(h) });
    }
    return outcome;
  });
  run.cancelled = claimed.cancelled.length;
  // More may be due than one run takes (several set for the same time): have the next tick carry on.
  if (claimed.released.length + claimed.cancelled.length + claimed.held.length >= (options.limit ?? RELEASE_LIMIT)) await signalHeldMessage(now);
  let first = true;
  for (const message of claimed.released) {
    if (!first && intervalMs > 0) await sleep(intervalMs);
    first = false;
    try {
      const settle = async (tx: Tx, s: SettledMessage) => {
        await recordAuditEvent(tx, {
          actorUserId: message.sentBy,
          action: s.status === "sent" ? "message.delivered" : "message.failed",
          outcome: "allowed",
          recordType: "message",
          recordId: s.messageId,
          details: { ...settledDetails(s), released: true },
        });
      };
      const sent = await deliverAndSettle(message, settle, message.sentBy);
      if (sent.status === "sent") run.released += 1;
      else run.failed += 1;
    } catch (error) {
      run.failed += 1;
      console.error("message.release_failed", { messageId: message.messageId, ...errorFields(error) });
    }
  }
  if (run.released + run.failed + run.cancelled > 0) {
    try {
      await getDb().transaction((tx) =>
        recordSystemEvent(tx, COMMS_ACTOR, { action: "message_release.run", record: { type: "message_release", id: null }, details: { ...run } }),
      );
    } catch (error) {
      console.error("message_release.event_failed", errorFields(error));
    }
  }
  return run;
}
