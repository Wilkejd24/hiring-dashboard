import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as z from "zod";
import type { AuditOutcome } from "@/data/core/schema";
import * as schema from "@/data/core/schema";
import { withAccess, type Actor } from "./index";
import { notAboutTheirLeaving } from "./offboarding-log";

/** The access log shows at most this many events, newest first (E01-REQ-14). */
export const ACCESS_LOG_LIMIT = 200;

/** The Access log tab shows this many events per page (E07-REQ-103). */
export const ACCESS_LOG_PAGE_SIZE = 50;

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
export async function listAccessLog(
  actor: Actor | null,
  filter: AccessLogFilter = {},
  paging: { offset: number; limit: number; page?: number } = { offset: 0, limit: ACCESS_LOG_LIMIT },
): Promise<AccessLogEntry[]> {
  const userId = filter.userId?.trim() || undefined;
  const recordId = filter.recordId?.trim() || undefined;
  const userIdValid = userId === undefined || z.uuid().safeParse(userId).success;

  return withAccess(
    actor,
    {
      permission: "access_log.read",
      action: "access_log.viewed",
      record: { type: "access_log" },
      details: {
        filter: { ...(userId ? { userId } : {}), ...(recordId ? { recordId } : {}) },
        ...(paging.page && paging.page > 1 ? { page: paging.page } : {}),
      },
    },
    async (tx, a) => {
      if (!userIdValid) return [];
      const where: SQL[] = [notAboutTheirLeaving(a.userId)];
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
        .where(and(...where))
        .orderBy(desc(schema.auditEvent.occurredAt), desc(schema.auditEvent.id))
        .limit(paging.limit)
        .offset(paging.offset);
      return rows.map(({ actorId, actorName, actorEmail, ...row }) => ({
        ...row,
        details: row.details ?? {},
        actor: actorId ? { id: actorId, name: actorName ?? "", email: actorEmail ?? "" } : null,
      }));
    },
  );
}

/**
 * One page of the access log (E07-REQ-103): 50 events, newest first, and
 * whether an older page exists. The same gate, event and filter as above.
 */
export async function listAccessLogPage(
  actor: Actor | null,
  filter: AccessLogFilter = {},
  page = 1,
): Promise<{ entries: AccessLogEntry[]; hasMore: boolean }> {
  const n = Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1;
  const rows = await listAccessLog(actor, filter, { offset: (n - 1) * ACCESS_LOG_PAGE_SIZE, limit: ACCESS_LOG_PAGE_SIZE + 1, page: n });
  return { entries: rows.slice(0, ACCESS_LOG_PAGE_SIZE), hasMore: rows.length > ACCESS_LOG_PAGE_SIZE };
}
