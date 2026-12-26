/** The audit line a job with no signed-in user writes. */

import { recordAuditEvent } from "@/data/core/audit";
import { type Tx } from "@/data/platform/db";
import type { SystemActor } from "./actors";

/**
 * Records one allowed event for a system job (AD-17, INV-9): no user,
 * `details.actor: "system"`. Details hold only ids, enum values and counts
 * (AD-15). Written in the caller's transaction, beside the change it records.
 */
export async function recordSystemEvent(
  tx: Tx,
  actor: SystemActor,
  event: { action: string; record: { type: string; id: string | null }; details?: Record<string, unknown> },
): Promise<void> {
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: event.action,
    outcome: "allowed",
    recordType: event.record.type,
    recordId: event.record.id,
    details: { ...(event.details ?? {}), actor: actor.kind },
  });
}
