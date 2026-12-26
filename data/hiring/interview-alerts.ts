import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/**
 * Epic 14, story 14.4 (E14-REQ-31): what Needs you says about the calendar: it
 * needs reconnecting, or an interview was moved or cancelled in Google Calendar
 * (story 14.3's sync sets `google_change`). Dismiss writes, so these live apart
 * from `needs-you.ts`, which never writes. Archived people and purged applications
 * are left out.
 */

export type InterviewAlert = {
  interviewId: string;
  applicationId: string;
  roleId: string;
  roleTitle: string;
  name: string;
  /** `email_fallback` (story 14.5): a pick was booked by email invite because Google didn't respond. */
  change: "moved" | "cancelled" | "email_fallback";
  /** The interview's start: the new time when it was moved. */
  startsAt: Date | null;
  /** When the change was seen, so Today can bring back an item hidden with "Later". */
  at: Date | null;
};

export type InterviewAlerts = { reconnectNeeded: boolean; changes: InterviewAlert[] };

export async function interviewAlertsTx(tx: Tx): Promise<InterviewAlerts> {
  const [connection] = await tx.select({ status: schema.calendarConnection.status }).from(schema.calendarConnection).limit(1);
  const rows = await tx
    .select({
      interviewId: schema.interview.id,
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
      change: schema.interview.googleChange,
      startsAt: schema.interview.startsAt,
      at: schema.interview.googleChangeAt,
    })
    .from(schema.interview)
    .innerJoin(schema.application, eq(schema.application.id, schema.interview.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(isNotNull(schema.interview.googleChange), isNull(schema.interview.googleChangeDismissedAt), isNull(person.archivedAt), isNull(schema.application.outcome)))
    .orderBy(asc(schema.interview.googleChangeAt), asc(schema.interview.id));
  const fallbacks = await tx
    .select({
      interviewId: schema.interview.id,
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
      startsAt: schema.interview.startsAt,
      at: schema.interview.fallbackAt,
    })
    .from(schema.interview)
    .innerJoin(schema.application, eq(schema.application.id, schema.interview.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.interview.status, "scheduled"), isNotNull(schema.interview.fallbackAt), isNull(schema.interview.fallbackDismissedAt), isNull(person.archivedAt), isNull(schema.application.outcome)))
    .orderBy(asc(schema.interview.fallbackAt), asc(schema.interview.id));
  return {
    reconnectNeeded: connection?.status === "reconnect_needed",
    changes: [
      ...rows.flatMap((r) => (r.change ? [{ ...r, change: r.change }] : [])),
      ...fallbacks.map((r) => ({ ...r, change: "email_fallback" as const })),
    ],
  };
}

/** Sets `google_change_dismissed_at`; the application id when an alert was there to dismiss, else null. */
export async function dismissInterviewAlertTx(tx: Tx, interviewId: string, now: Date): Promise<{ applicationId: string } | null> {
  const [row] = await tx
    .update(schema.interview)
    .set({ googleChangeDismissedAt: now })
    .where(and(eq(schema.interview.id, interviewId), isNotNull(schema.interview.googleChange), isNull(schema.interview.googleChangeDismissedAt)))
    .returning({ applicationId: schema.interview.applicationId });
  if (row) return row;
  // Story 14.5: "Booked by email invite: Google didn't respond".
  const [fallback] = await tx
    .update(schema.interview)
    .set({ fallbackDismissedAt: now })
    .where(and(eq(schema.interview.id, interviewId), isNotNull(schema.interview.fallbackAt), isNull(schema.interview.fallbackDismissedAt)))
    .returning({ applicationId: schema.interview.applicationId });
  return fallback ?? null;
}
