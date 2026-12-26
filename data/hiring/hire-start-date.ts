// The start date of a hired application: checking it, saving it and what the Hired dialog needs.

import { and, desc, eq, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { START_DATE_DAYS_BEFORE, daysBetween, startDateRange } from "./start-date";
import * as schema from "./schema";
import type { RoleStatus } from "./model";

/**
 * Epic 8 story 8.1 (AD-E8-1, AD-E8-2): the start date of a Hired application. One `onboarding` row per application,
 * created in the transaction that marks it Hired. Each operation takes an open transaction and checks no app-role
 * permission: callers reach them through `data/access/onboarding.ts` and `data/access/moves.ts`. A calendar date is a
 * `YYYY-MM-DD` string in the church's time zone, never a `Date`.
 */

const REQUIRED = "Enter the start date.";

export function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** E08-REQ-01, 02: a real calendar date, required; the range is checked by `checkStartDateRange` against the clock. */
export const startDateField = z
  .string({ error: REQUIRED })
  .trim()
  .min(1, { error: REQUIRED })
  .refine(isRealDay, { error: "Enter the start date as a calendar date." });

/** E08-REQ-02: refuses a date outside the range; the message names the limits' meaning, not the limits. */
export function checkStartDateRange(startDate: string, now: Date = new Date()): void {
  const { min, max } = startDateRange(now);
  if (startDate < min || startDate > max) {
    throw new HiringInputError(
      "invalid_input",
      "Check the highlighted fields.",
      { startDate: `Choose a date from ${START_DATE_DAYS_BEFORE} days ago to a year from today.` },
    );
  }
}

/** E08-REQ-07: moving a start date needs a date and a reason. */
export const changeStartDateSchema = z.object({
  startDate: startDateField,
  reason: z
    .string({ error: "Enter a reason." })
    .trim()
    .min(1, { error: "Enter a reason." })
    .max(1000, { error: "Keep the reason under 1,000 characters." }),
});

/**
 * E08-REQ-01, AD-E8-1: creates the onboarding row for an application that was just marked Hired and records
 * `start_date_set` in the same transaction (E08-REQ-09). The caller has checked the hire.
 */
export async function createOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, startDate: string): Promise<void> {
  checkStartDateRange(startDate);
  await tx.insert(schema.onboarding).values({ id: uuidv7(), applicationId, startDate, createdBy: actorUserId });
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "start_date_set", fromValue: null, toValue: startDate });
}

export type StartDateChange = { applicationId: string; roleId: string; from: string; to: string; daysMoved: number; changed: boolean };

/**
 * E08-REQ-07, 09, 55, 56: moves a Hired application's start date, with a reason. History holds the old and new
 * dates. Unfinished due dates move with it once tasks exist (story 8.4 adds them; AD-E8-2). An unchanged date
 * records nothing. Works in any role status and under a legal hold; an archived application is refused by the caller.
 */
export async function changeStartDateTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  startDate: string,
  reason: string,
): Promise<StartDateChange | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ id: schema.onboarding.id, startDate: schema.onboarding.startDate, roleId: schema.application.roleId, outcome: schema.application.outcome })
    .from(schema.application)
    .leftJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(eq(schema.application.id, applicationId))
    .for("update", { of: schema.application });
  if (!row) return null;
  if (row.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has a start date.");
  if (!row.id || !row.startDate) {
    // Hired before story 8.1: no start date was ever asked for. Setting one creates the row.
    checkStartDateRange(startDate);
    await createOnboardingTx(tx, applicationId, actorUserId, startDate);
    return { applicationId, roleId: row.roleId, from: startDate, to: startDate, daysMoved: 0, changed: true };
  }
  const base = { applicationId, roleId: row.roleId, from: row.startDate, to: startDate, daysMoved: daysBetween(row.startDate, startDate) };
  if (row.startDate === startDate) return { ...base, changed: false };
  checkStartDateRange(startDate);
  const now = new Date();
  await tx.update(schema.onboarding).set({ startDate, updatedAt: now }).where(eq(schema.onboarding.id, row.id));
  // AD-E8-2: Open tasks move by the same number of days; Done and Skipped ones keep their dates.
  if (base.daysMoved !== 0) {
    await tx
      .update(schema.onboardingTask)
      .set({ dueDate: sql`(${schema.onboardingTask.dueDate} + ${base.daysMoved}::int)`, updatedAt: now })
      .where(and(eq(schema.onboardingTask.onboardingId, row.id), eq(schema.onboardingTask.state, "open")));
  }
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "start_date_changed", fromValue: row.startDate, toValue: startDate, reason });
  return { ...base, changed: true };
}

/** What the profile shows of an application's onboarding (story 8.1: the start date only). */
export type OnboardingSummary = { startDate: string; status: string };

export async function getOnboardingTx(tx: Tx, applicationId: string): Promise<OnboardingSummary | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ startDate: schema.onboarding.startDate, status: schema.onboarding.status })
    .from(schema.onboarding)
    .where(eq(schema.onboarding.applicationId, applicationId));
  return row ?? null;
}

/** E08-REQ-06: another Hired application of the same person. */
export type PriorHire = { roleId: string; roleTitle: string; hiredOn: string };

/** Everything the Hired dialog needs before it opens (E08-REQ-03, 04, 06). */
export type HirePrep = {
  /** E08-REQ-06: the person's earlier Hired application for another role, if any. */
  priorHire: PriorHire | null;
  roleId: string;
  roleTitle: string;
  roleStatus: RoleStatus;
  /** Applications still open in the role, this one included (E08-REQ-04: what a close-out would decline). */
  openCount: number;
  /** The range the date field accepts, in church time. */
  range: { min: string; max: string };
  /** Today in church time, as the field's starting hint. */
  today: string;
};

export async function hirePrepTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<HirePrep | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId, roleStatus: schema.role.status, roleTitle: schema.role.title })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const [prior] = await tx
    .select({ roleId: schema.role.id, roleTitle: schema.role.title, decidedAt: schema.application.decidedAt })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(and(eq(schema.application.personId, app.personId), eq(schema.application.outcome, "hired"), ne(schema.application.id, applicationId)))
    .orderBy(desc(schema.application.decidedAt))
    .limit(1);
  const open = await tx
    .select({ id: schema.application.id, outcome: schema.application.outcome })
    .from(schema.application)
    .where(eq(schema.application.roleId, app.roleId));
  return {
    priorHire: prior?.decidedAt ? { roleId: prior.roleId, roleTitle: prior.roleTitle, hiredOn: churchDate(prior.decidedAt) } : null,
    roleId: app.roleId,
    roleTitle: app.roleTitle,
    roleStatus: app.roleStatus,
    openCount: open.filter((r) => r.outcome === null).length,
    range: startDateRange(now),
    today: churchDate(now),
  };
}
