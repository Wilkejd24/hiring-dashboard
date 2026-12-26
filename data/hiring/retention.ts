import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import type { ApplicationOrigin, ApplicationOutcome, RoleStatus } from "./model";
import * as schema from "./schema";

/**
 * Retention (story 6.6, INV-6, AD-8, E06-REQ-01..05). The one place the
 * retention period and the retention clock are defined; story 6.7's purge
 * uses `effectivePurgeDateSql` and `isHeldSql` from here.
 *
 * Clock: an application with no outcome has no purge date. An imported
 * application with an outcome counts from its decision date (`decided_at`).
 * Any other application counts from its role's `closed_at`, only while the
 * role is Filled or Closed (closing a role decides every open application;
 * reopening clears `closed_at`, so the clock clears). Purge date = start +
 * `RETENTION_PERIOD`; the date shown and used is never before `PURGE_STARTS_ON`.
 * Epic 8 story 8.2: while `HIRED_EXEMPT_FROM_PURGE` is true, a Hired application
 * has no purge date at all.
 */

/**
 * E06-REQ-01: THE retention period, in whole years. PLACEHOLDER: the hiring
 * manager set one year on 2026-12-15 until the church's employment lawyer
 * answers PRD OQ-4. Change it here only; the TS clock and the SQL both read it.
 */
export const RETENTION_PERIOD = { years: 1 } as const;

/** E06-REQ-02: false until the church's employment lawyer confirms the period (PRD OQ-4). */
export const RETENTION_PERIOD_CONFIRMED = false;

/**
 * E08-REQ-10, 12 (story 8.2, D3, D17): while true, a Hired application has no purge
 * date, and its documents, notes, messages, votes, steps and onboarding are kept.
 * TRUE until the church's employment lawyer answers PRD OQ-4 (Epic 8). The lawyer's
 * answer changes this one place: set it to false and the normal clock applies to
 * Hired applications again, everywhere (the TS clock, the SQL, the purge, the Records page).
 * It is a rule, never a per-row flag.
 */
export const HIRED_EXEMPT_FROM_PURGE = true;

/** E08-REQ-11: shown wherever a retention date would show for a Hired application. */
export const KEPT_HIRED_LABEL = "Kept: hired (pending the employment lawyer)";

/** The period as people read it. */
export const RETENTION_PERIOD_LABEL = RETENTION_PERIOD.years === 1 ? "1 year" : `${RETENTION_PERIOD.years} years`;

/** E06-REQ-02: shown beside the period while it is unconfirmed. */
export const RETENTION_PERIOD_PENDING_NOTE = "pending confirmation by the church's employment lawyer";

/**
 * No purge runs before this date (UTC midnight, 2027-02-01), so the hiring
 * manager has about 30 days to review what is due, export it, or place holds.
 * A purge date earlier than this is shown and applied as this date.
 */
export const PURGE_STARTS_ON = new Date(Date.UTC(2027, 1, 1));

/** E06-REQ-15: the Records page lists purges due within this many days (and any already past). */
export const PURGE_NOTICE_DAYS = 30;

/** What the clock needs to know about one application. */
export type RetentionInput = {
  origin: ApplicationOrigin;
  outcome: ApplicationOutcome | null;
  decidedAt: Date | null;
  roleStatus: RoleStatus;
  roleClosedAt: Date | null;
};

const endedRole = (status: RoleStatus) => status === "filled" || status === "closed";

/** E08-REQ-10: a Hired application the exemption keeps, with no purge date. */
export function isKeptHired(app: Pick<RetentionInput, "outcome">): boolean {
  return HIRED_EXEMPT_FROM_PURGE && app.outcome === "hired";
}

/** When the retention clock started, or null when the application has no purge date (E06-REQ-03..05). */
export function retentionStart(app: RetentionInput): Date | null {
  if (app.outcome === null) return null;
  if (isKeptHired(app)) return null;
  if (app.origin === "imported") return app.decidedAt;
  return endedRole(app.roleStatus) ? app.roleClosedAt : null;
}

/**
 * `start` plus the retention period, in UTC. Feb 29 lands on Feb 28, as
 * Postgres's `+ interval '1 year'` does, so this agrees with `purgeDateSql`.
 */
export function addRetentionPeriod(start: Date): Date {
  const year = start.getUTCFullYear() + RETENTION_PERIOD.years;
  const month = start.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const result = new Date(start.getTime());
  result.setUTCFullYear(year, month, Math.min(start.getUTCDate(), lastDay));
  return result;
}

/** The purge date by the clock alone, or null. */
export function purgeDate(app: RetentionInput): Date | null {
  const start = retentionStart(app);
  return start ? addRetentionPeriod(start) : null;
}

/** The purge date shown and used: never before `PURGE_STARTS_ON`. */
export function effectivePurgeDate(app: RetentionInput): Date | null {
  const date = purgeDate(app);
  if (!date) return null;
  return date.getTime() < PURGE_STARTS_ON.getTime() ? PURGE_STARTS_ON : date;
}

/** E06-REQ-06: what the profile says about one application, before holds. */
export type RetentionState =
  | { kind: "no_decision" }
  | { kind: "role_open" }
  | { kind: "kept_hired" }
  | { kind: "dated"; purgeOn: Date };

export function retentionState(app: RetentionInput): RetentionState {
  if (app.outcome === null) return { kind: "no_decision" };
  if (isKeptHired(app)) return { kind: "kept_hired" };
  const purgeOn = effectivePurgeDate(app);
  return purgeOn ? { kind: "dated", purgeOn } : { kind: "role_open" };
}

// --- The same rule in SQL (one definition; tests check it agrees with the TS above) ---

/** The retention start for `application` joined to its `role`; NULL when there is no purge date. */
export const retentionStartSql: SQL<Date | null> = sql<Date | null>`(case
  when ${schema.application.outcome} is null then null
  when ${sql.raw(String(HIRED_EXEMPT_FROM_PURGE))} and ${schema.application.outcome} = 'hired' then null
  when ${schema.application.origin} = 'imported' then ${schema.application.decidedAt}
  when ${schema.role.status} in ('filled', 'closed') then ${schema.role.closedAt}
  else null end)`;

const periodSql = sql.raw(`interval '${RETENTION_PERIOD.years} years'`);
const purgeStartsOnSql = sql.raw(`'${PURGE_STARTS_ON.toISOString()}'::timestamptz`);

/** Start plus the period, computed in UTC whatever the session time zone. */
export const purgeDateSql: SQL<Date | null> = sql<Date | null>`(((${retentionStartSql}) at time zone 'UTC' + ${periodSql}) at time zone 'UTC')`;

/** The purge date floored at `PURGE_STARTS_ON`; NULL stays NULL (GREATEST alone would ignore it). */
export const effectivePurgeDateSql: SQL<Date | null> = sql<Date | null>`(case when ${purgeDateSql} is null then null
  else greatest(${purgeDateSql}, ${purgeStartsOnSql}) end)`;

/**
 * E06-REQ-08: true when an active legal hold covers `application`, through
 * its candidate (person) or its role. Story 6.7's purge skips these.
 * Like `effectivePurgeDateSql`, it names the `application` (and `role`)
 * tables themselves: use it only in a query over the unaliased tables, never
 * with an alias or a `DELETE ... USING`, or it would test the wrong rows.
 */
export const isHeldSql: SQL<boolean> = sql<boolean>`exists (select 1 from ${schema.legalHold}
  where ${schema.legalHold.releasedAt} is null
    and (${schema.legalHold.personId} = ${schema.application.personId} or ${schema.legalHold.roleId} = ${schema.application.roleId}))`;

/** E06-REQ-08: which of `applicationIds` an active hold covers (all held applications when omitted). */
export async function heldApplicationIdsTx(tx: Tx, applicationIds?: string[]): Promise<Set<string>> {
  if (applicationIds && applicationIds.length === 0) return new Set();
  const rows = await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(applicationIds ? and(inArray(schema.application.id, applicationIds), isHeldSql) : isHeldSql);
  return new Set(rows.map((r) => r.id));
}

/** One application's retention as computed by SQL (for the agreement test and the purge). */
export type RetentionRow = RetentionInput & { id: string; purgeOn: Date | null; held: boolean };

/** Every application (or the given ones) with the SQL-computed effective purge date and hold flag. */
export async function applicationRetentionRowsTx(tx: Tx, applicationIds?: string[]): Promise<RetentionRow[]> {
  if (applicationIds && applicationIds.length === 0) return [];
  const query = tx
    .select({
      id: schema.application.id,
      origin: schema.application.origin,
      outcome: schema.application.outcome,
      decidedAt: schema.application.decidedAt,
      roleStatus: schema.role.status,
      roleClosedAt: schema.role.closedAt,
      purgeOn: effectivePurgeDateSql.mapWith((v: string | Date | null) => (v === null ? null : new Date(v))),
      held: isHeldSql.mapWith(Boolean),
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId));
  return applicationIds ? query.where(inArray(schema.application.id, applicationIds)) : query;
}

/** E06-REQ-15: an application due for purge soon (or already past), not held. */
export type DueApplication = {
  applicationId: string;
  personName: string;
  roleId: string;
  roleTitle: string;
  purgeOn: Date;
};

/**
 * E06-REQ-15: unheld applications whose effective purge date is on or before
 * `now` + `PURGE_NOTICE_DAYS`, soonest first. Held ones are left out: the
 * Records page lists their hold instead.
 */
export async function dueApplicationsTx(tx: Tx, now: Date): Promise<DueApplication[]> {
  const horizon = new Date(now.getTime() + PURGE_NOTICE_DAYS * 24 * 60 * 60 * 1000);
  return tx
    .select({
      applicationId: schema.application.id,
      personName: person.name,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      purgeOn: effectivePurgeDateSql.mapWith((v: string | Date) => new Date(v)),
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(sql`${effectivePurgeDateSql} <= ${horizon.toISOString()}::timestamptz`, sql`not ${isHeldSql}`))
    .orderBy(asc(effectivePurgeDateSql), asc(person.name)) as Promise<DueApplication[]>;
}

/** E08-REQ-11: how many applications the Hired exemption keeps (0 when the exemption is off). A count only. */
export async function keptHiredCountTx(tx: Tx): Promise<number> {
  if (!HIRED_EXEMPT_FROM_PURGE) return 0;
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.application).where(eq(schema.application.outcome, "hired"));
  return row?.n ?? 0;
}
