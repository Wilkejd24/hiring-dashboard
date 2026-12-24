import { and, eq, gt, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { auditEvent } from "../../core/schema";
import { storageDeletion } from "../../hiring/schema";
import type { Db, Tx } from "../../platform/db";
import {
  receipt,
  receiptAccount,
  receiptAccountChoice,
  receiptChartYear,
  receiptFile,
  receiptHandIn,
  receiptHandInItem,
  receiptMileageRate,
  receiptPerson,
  receiptSettings,
  receiptSplit,
  receiptTrip,
  receiptUsualTrip,
} from "../schema";
import { MOVE_ID_PREFIX } from "./mapping";
import { chunks, lastTakenBack, MOVE_ACTIONS } from "./plan";

/**
 * Taking a move back (story 21.6): what was moved and nobody has changed or handed in since. A record the move made
 * has the old app's id, and both its times the same until something changes it in the portal.
 */

const movedReceipt = isNotNull(receipt.oldId);
const untouchedReceipt = and(movedReceipt, eq(receipt.updatedAt, receipt.createdAt));
const untouchedTrip = and(isNotNull(receiptTrip.oldId), eq(receiptTrip.updatedAt, receiptTrip.createdAt));
const untouchedUsual = and(isNotNull(receiptUsualTrip.oldId), eq(receiptUsualTrip.updatedAt, receiptUsualTrip.createdAt));

/** `setup` is the accounts and mileage rates the move added. */
export type TakeBackCounts = { receipts: number; trips: number; usualTrips: number; kept: number; setup: number };

export async function takeBackCounts(db: Db | Tx): Promise<TakeBackCounts> {
  const count = async (table: typeof receipt | typeof receiptTrip | typeof receiptUsualTrip, where: ReturnType<typeof and>) =>
    (await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where))[0]!.n;
  const receipts = await count(receipt, untouchedReceipt);
  const trips = await count(receiptTrip, untouchedTrip);
  const usualTrips = await count(receiptUsualTrip, untouchedUsual);
  const all = (await count(receipt, movedReceipt)) + (await count(receiptTrip, isNotNull(receiptTrip.oldId))) + (await count(receiptUsualTrip, isNotNull(receiptUsualTrip.oldId)));
  const added = async (table: typeof receiptAccount | typeof receiptMileageRate) =>
    (await db.select({ n: sql<number>`count(*)::int` }).from(table).where(isNotNull(table.oldId)))[0]!.n;
  const setup = (await added(receiptAccount)) + (await added(receiptMileageRate));
  return { receipts, trips, usualTrips, kept: all - receipts - trips - usualTrips, setup };
}

/** Removes it all, and queues the stored files for deletion. The caller deletes the files once this is committed. */
export async function takeBackTx(tx: Tx, by: string): Promise<TakeBackCounts & { keys: string[] }> {
  const counts = await takeBackCounts(tx);
  const since = await lastTakenBack(tx);
  const receipts = (await tx.select({ id: receipt.id }).from(receipt).where(untouchedReceipt).for("update")).map((r) => r.id);
  const keys = new Set<string>();

  const handIns = new Set<string>();
  for (const part of chunks(receipts, 2000)) {
    for (const f of await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, part))) {
      for (const key of [f.originalKey, f.readableKey, f.thumbnailKey]) if (key) keys.add(key);
    }
    const items = await tx.delete(receiptHandInItem).where(inArray(receiptHandInItem.receiptId, part)).returning({ handInId: receiptHandInItem.handInId });
    for (const i of items) handIns.add(i.handInId);
    await tx.delete(receiptAccountChoice).where(inArray(receiptAccountChoice.receiptId, part));
    await tx.delete(receipt).where(inArray(receipt.id, part));
  }
  for (const part of chunks([...handIns], 2000)) {
    await tx
      .delete(receiptHandIn)
      .where(and(inArray(receiptHandIn.id, part), sql`not exists (select 1 from ${receiptHandInItem} where ${receiptHandInItem.handInId} = ${receiptHandIn.id})`));
  }
  // Choices whose receipt the old app had deleted.
  await tx.delete(receiptAccountChoice).where(and(like(sql`${receiptAccountChoice.id}::text`, `${MOVE_ID_PREFIX}%`), isNull(receiptAccountChoice.receiptId)));
  await tx.delete(receiptTrip).where(untouchedTrip);
  await tx.delete(receiptUsualTrip).where(untouchedUsual);

  // Accounts and rates the move added, unless changed or in use.
  await tx.delete(receiptAccount).where(
    and(
      isNotNull(receiptAccount.oldId),
      eq(receiptAccount.updatedAt, receiptAccount.createdAt),
      sql`not exists (select 1 from ${receiptSplit} where ${receiptSplit.accountId} = ${receiptAccount.id})`,
      sql`not exists (select 1 from ${receiptAccountChoice} where ${or(eq(receiptAccountChoice.chosenAccountId, receiptAccount.id), eq(receiptAccountChoice.suggestedAccountId, receiptAccount.id))})`,
    ),
  );
  await tx.delete(receiptMileageRate).where(
    and(
      isNotNull(receiptMileageRate.oldId),
      eq(receiptMileageRate.updatedAt, receiptMileageRate.createdAt),
      // A trip with no hand-in holding it is priced by the rate of its date.
      sql`not exists (select 1 from ${receiptTrip} where ${receiptTrip.date} >= ${receiptMileageRate.startsOn} and (${receiptMileageRate.endsOn} is null or ${receiptTrip.date} <= ${receiptMileageRate.endsOn}) and not exists (select 1 from ${receiptHandInItem} where ${receiptHandInItem.tripId} = ${receiptTrip.id} and ${receiptHandInItem.releasedAt} is null))`,
    ),
  );

  const events = await tx
    .select({ action: auditEvent.action, details: auditEvent.details, recordId: auditEvent.recordId, at: auditEvent.occurredAt })
    .from(auditEvent)
    .where(and(inArray(auditEvent.action, [MOVE_ACTIONS.sharedMoved, MOVE_ACTIONS.personMoved, MOVE_ACTIONS.fileStored]), eq(auditEvent.outcome, "allowed"), gt(auditEvent.occurredAt, since)));
  const changedSince = async (action: string, at: Date, actor?: string) =>
    (
      await tx
        .select({ id: auditEvent.id })
        .from(auditEvent)
        .where(and(eq(auditEvent.action, action), eq(auditEvent.outcome, "allowed"), gt(auditEvent.occurredAt, at), actor ? eq(auditEvent.actorUserId, actor) : undefined))
        .limit(1)
    ).length > 0;

  for (const e of events) {
    if (e.action === MOVE_ACTIONS.fileStored) {
      keys.add(`receipts/${e.recordId}`);
      continue;
    }
    const d = e.details as { years?: number[]; church?: boolean; filled?: string[] };
    if (e.action === MOVE_ACTIONS.sharedMoved) {
      if (d.years?.length) {
        await tx
          .delete(receiptChartYear)
          .where(and(inArray(receiptChartYear.year, d.years), sql`not exists (select 1 from ${receiptAccount} where ${receiptAccount.year} = ${receiptChartYear.year})`));
      }
      if (d.church && !(await changedSince("receipt_setup.church_place_set", e.at))) {
        await tx.update(receiptSettings).set({ churchLabel: null, churchLat: null, churchLon: null, updatedBy: by, updatedAt: new Date() }).where(eq(receiptSettings.id, 1));
      }
    } else if (d.filled?.length && e.recordId && !(await changedSince("receipt_person.place_saved", e.at, e.recordId))) {
      const clear = {
        ...(d.filled.includes("home") ? { homeLabel: null, homeLat: null, homeLon: null } : {}),
        ...(d.filled.includes("area") ? { areaLabel: null, areaLat: null, areaLon: null } : {}),
        ...(d.filled.includes("roleTitle") ? { roleTitle: "" } : {}),
      };
      await tx.update(receiptPerson).set(clear).where(eq(receiptPerson.userId, e.recordId));
      await tx.delete(receiptPerson).where(and(eq(receiptPerson.userId, e.recordId), isNull(receiptPerson.homeLabel), isNull(receiptPerson.areaLabel), isNull(receiptPerson.reportEmails), eq(receiptPerson.roleTitle, "")));
    }
  }

  // A file a kept receipt still holds stays.
  const all = [...keys];
  for (const part of chunks(all, 2000)) {
    const held = await tx
      .select({ a: receiptFile.originalKey, b: receiptFile.readableKey, c: receiptFile.thumbnailKey })
      .from(receiptFile)
      .where(or(inArray(receiptFile.originalKey, part), inArray(receiptFile.readableKey, part), inArray(receiptFile.thumbnailKey, part)));
    for (const h of held) for (const key of [h.a, h.b, h.c]) if (key) keys.delete(key);
  }
  for (const part of chunks([...keys])) await tx.insert(storageDeletion).values(part.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
  return { ...counts, keys: [...keys] };
}
