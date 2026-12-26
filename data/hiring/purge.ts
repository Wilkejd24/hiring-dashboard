import { and, asc, eq, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { effectivePurgeDateSql, isHeldSql, PURGE_STARTS_ON } from "./retention";
import * as schema from "./schema";
import { PURGE_BATCH, type DeletedRows, addRows } from "./purge-rows";
import { type PurgedApplication, deleteApplicationDataTx, deletePersonIfEmptyTx } from "./purge-delete";
import { deleteEndedRoleShareLinksTx } from "./purge-share-links";

/**
 * The daily purge's database work (story 6.7, E06-REQ-11..14, INV-6, AD-8).
 * Each function takes an open transaction and checks nothing about the
 * caller: `data/access/purge.ts` runs them as the `system` actor, one
 * application per transaction, and records each purge.
 *
 * Due and held come from story 6.6's one clock (`effectivePurgeDateSql`,
 * `isHeldSql`), always over the unaliased `application` and `role` tables.
 * Every foreign key is NO ACTION, so rows go children first; a row this
 * module forgot would make the delete fail and roll the application back,
 * never leave half of it. The guard test checks `PURGE_HANDLED_TABLES`
 * against the live foreign keys.
 */

/** An application the purge could not delete is left alone this many days, then tried again. */
export const PURGE_RETRY_DAYS = 7;

/** Not set aside: no purge failure within the last `PURGE_RETRY_DAYS` before `now`. */
const notRecentlyFailedSql = (now: Date) => {
  const since = new Date(now.getTime() - PURGE_RETRY_DAYS * 24 * 60 * 60 * 1000);
  return sql`not exists (select 1 from ${schema.purgeFailure} where ${schema.purgeFailure.applicationId} = ${schema.application.id}
    and ${schema.purgeFailure.lastFailedAt} > ${since.toISOString()}::timestamptz)`;
};

const dueSql = (now: Date) => and(sql`${effectivePurgeDateSql} <= ${now.toISOString()}::timestamptz`, sql`not ${isHeldSql}`);

/**
 * E06-REQ-11, 08: applications whose effective purge date is on or before
 * `now` and that no active legal hold covers, oldest date first. Nothing
 * before `PURGE_STARTS_ON`. With `applicationId` and `lock` it re-checks one
 * application under `FOR UPDATE` (the purge's check inside its transaction).
 * The one query the purge selects and re-checks with. Selecting a batch (no
 * `applicationId`) also leaves out applications that failed within
 * `PURGE_RETRY_DAYS`, so failures can never fill every batch.
 */
export async function dueForPurgeTx(
  tx: Tx,
  now: Date,
  opts: { applicationId?: string; lock?: boolean; limit?: number } = {},
): Promise<{ applicationId: string; roleId: string; personId: string }[]> {
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return [];
  const query = tx
    .select({ applicationId: schema.application.id, roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(and(dueSql(now), opts.applicationId ? eq(schema.application.id, opts.applicationId) : notRecentlyFailedSql(now)))
    .orderBy(asc(effectivePurgeDateSql), asc(schema.application.id))
    .limit(opts.limit ?? PURGE_BATCH);
  return opts.lock ? query.for("update", { of: schema.application }) : query;
}

/**
 * E06-REQ-11..13: purges one application in the caller's transaction. Locks
 * its role, the application and its person `FOR UPDATE` (as `placeHoldTx`
 * locks its target, so a hold being placed makes this wait for it), then re-checks due and not held
 * under lock: a hold placed meanwhile wins and the result is null. Then
 * `deleteApplicationDataTx`, `deletePersonIfEmptyTx` and
 * `deleteEndedRoleShareLinksTx`; the role and its setups stay.
 */
export async function purgeApplicationTx(tx: Tx, applicationId: string, now: Date): Promise<PurgedApplication | null> {
  const [app] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  // Lock order role, application, person: the order moves (role, application), adding a candidate
  // (role, person) and updateApplicantTx (application, person) already take, so none can deadlock with it.
  await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, app.roleId)).for("update");
  await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, applicationId)).for("update");
  await tx.select({ id: person.id }).from(person).where(eq(person.id, app.personId)).for("update");
  const [due] = await dueForPurgeTx(tx, now, { applicationId, lock: true, limit: 1 });
  if (!due) return null;

  const deleted = await deleteApplicationDataTx(tx, applicationId);
  if (!deleted) return null;
  const result: DeletedRows = { rows: deleted.rows, filesQueued: deleted.filesQueued };
  const personResult = await deletePersonIfEmptyTx(tx, app.personId);
  addRows(result, personResult);
  addRows(result, await deleteEndedRoleShareLinksTx(tx, app.roleId));
  return { applicationId, roleId: app.roleId, personId: app.personId, personPurged: personResult.deleted, googleEventIds: deleted.googleEventIds, ...result };
}
