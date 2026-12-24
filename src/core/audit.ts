import { v7 as uuidv7 } from "uuid";
import { auditEvent, type AuditOutcome } from "@/src/core/schema";
import type { Db, Tx } from "@/src/platform/db";
import { errorFields } from "@/src/core/log";

/** The database or an open transaction on it. */
export type DbOrTx = Db | Tx;

export type AuditEventInput = {
  /** The signed-in user who acted; null when nobody is signed in (sign-in attempts). */
  actorUserId: string | null;
  /** `noun.verb`, for example `user.viewed` or `sign_in.refused`. */
  action: string;
  outcome: AuditOutcome;
  recordType: string;
  recordId?: string | null;
  details?: Record<string, unknown>;
};

/**
 * Appends one audit event (INV-9). There is deliberately no update or delete:
 * audit events are permanent, and the database refuses both.
 */
export async function recordAuditEvent(db: DbOrTx, event: AuditEventInput): Promise<string> {
  const row = auditRow(event);
  await db.insert(auditEvent).values(row);
  return row.id;
}

/** An event as its row, stamped now. */
export function auditRow(event: AuditEventInput) {
  return {
    id: uuidv7(),
    occurredAt: new Date(),
    actorUserId: event.actorUserId,
    action: event.action,
    outcome: event.outcome,
    recordType: event.recordType,
    recordId: event.recordId ?? null,
    details: event.details ?? {},
  };
}

/** Several events in one statement, each the row `recordAuditEvent` would have written when it was made. */
export async function recordAuditRows(db: DbOrTx, rows: ReturnType<typeof auditRow>[]): Promise<void> {
  if (rows.length > 0) await db.insert(auditEvent).values(rows);
}

/**
 * For places where the audit write must never change the answer (sign-in):
 * a failure is logged, not thrown.
 */
export async function recordAuditEventSafely(db: DbOrTx, event: AuditEventInput): Promise<void> {
  try {
    await recordAuditEvent(db, event);
  } catch (error) {
    console.error("audit_event.write_failed", {
      action: event.action,
      ...errorFields(error),
    });
  }
}
