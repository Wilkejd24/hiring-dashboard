import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as z from "zod";
import type { AuditOutcome } from "@/src/core/schema";
import * as schema from "@/src/core/schema";
import { withAccess, type Actor } from "./index";

/** The access log shows at most this many events, newest first (E01-REQ-14). */
export const ACCESS_LOG_LIMIT = 200;

export type AccessLogFilter = {
  /** Who did it: the actor's user id. */
  userId?: string;
  /** What it was done to: the record id. */
  recordId?: string;
};

export type AccessLogEntry = {
  id: string;
  occurredAt: Date;
  action: string;
  outcome: AuditOutcome;
  recordType: string;
  recordId: string | null;
  details: Record<string, unknown>;
  actor: { id: string; name: string; email: string } | null;
  /** The record's display name, when the record is a user. */
  recordName: string | null;
};

const actorUser = alias(schema.user, "actor_user");
const recordUser = alias(schema.user, "record_user");

/**
 * The access log (E01-REQ-14), through the gate with `access_log.read`.
 * Event `access_log.viewed` records the filter used. A malformed user id
 * matches nothing rather than failing.
 */
export async function listAccessLog(actor: Actor | null, filter: AccessLogFilter = {}): Promise<AccessLogEntry[]> {
  const userId = filter.userId?.trim() || undefined;
  const recordId = filter.recordId?.trim() || undefined;
  const userIdValid = userId === undefined || z.uuid().safeParse(userId).success;

  return withAccess(
    actor,
    {
      permission: "access_log.read",
      action: "access_log.viewed",
      record: { type: "access_log" },
      details: { filter: { ...(userId ? { userId } : {}), ...(recordId ? { recordId } : {}) } },
    },
    async (tx) => {
      if (!userIdValid) return [];
      const where: SQL[] = [];
      if (userId) where.push(eq(schema.auditEvent.actorUserId, userId));
      if (recordId) where.push(eq(schema.auditEvent.recordId, recordId));
      const rows = await tx
        .select({
          id: schema.auditEvent.id,
          occurredAt: schema.auditEvent.occurredAt,
          action: schema.auditEvent.action,
          outcome: schema.auditEvent.outcome,
          recordType: schema.auditEvent.recordType,
          recordId: schema.auditEvent.recordId,
          details: schema.auditEvent.details,
          actorId: actorUser.id,
          actorName: actorUser.name,
          actorEmail: actorUser.email,
          recordName: recordUser.name,
        })
        .from(schema.auditEvent)
        .leftJoin(actorUser, eq(actorUser.id, schema.auditEvent.actorUserId))
        .leftJoin(
          recordUser,
          and(eq(schema.auditEvent.recordType, "user"), eq(sql`${recordUser.id}::text`, schema.auditEvent.recordId)),
        )
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(schema.auditEvent.occurredAt), desc(schema.auditEvent.id))
        .limit(ACCESS_LOG_LIMIT);
      return rows.map(({ actorId, actorName, actorEmail, ...row }) => ({
        ...row,
        details: row.details ?? {},
        actor: actorId ? { id: actorId, name: actorName ?? "", email: actorEmail ?? "" } : null,
      }));
    },
  );
}
