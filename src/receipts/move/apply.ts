import { eq, inArray, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { storageDeletion } from "../../hiring/schema";
import type { Tx } from "../../platform/db";
import {
  receipt,
  receiptAccount,
  receiptAccountChoice,
  receiptChartYear,
  receiptFile,
  receiptHandIn,
  receiptHandInItem,
  receiptLineItem,
  receiptMileageRate,
  receiptPerson,
  receiptSplit,
  receiptTrip,
  receiptUsualTrip,
} from "../schema";
import { saveChurchPlaceTx } from "../trips";
import { handInDays, moveId } from "./mapping";
import { chunks, planShared, storedCopies, type PersonPlan } from "./plan";
import type { OldPerson, OldShared } from "./wire";

/** The move's changes (story 21.6). Each runs in the caller's one transaction, behind one lock for the whole move. */

export const lockMove = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('receipt_move', 0))`);

/** The accounts, rates and church place the portal lacks. Nothing the portal holds is changed. */
export async function applySharedTx(tx: Tx, shared: OldShared, by: string) {
  await lockMove(tx);
  const plan = await planShared(tx, shared);
  const years: number[] = [];
  for (const year of new Set(plan.accounts.add.map((a) => a.year))) {
    const made = await tx.insert(receiptChartYear).values({ year }).onConflictDoNothing().returning({ year: receiptChartYear.year });
    if (made.length) years.push(year);
  }
  const now = new Date();
  for (const part of chunks(plan.accounts.add)) {
    await tx.insert(receiptAccount).values(
      part.map((a) => {
        const at = a.createdAt && !Number.isNaN(Date.parse(a.createdAt)) ? new Date(a.createdAt) : now;
        const retired = a.archivedAt ? (Number.isNaN(Date.parse(a.archivedAt)) ? now : new Date(a.archivedAt)) : null;
        return { id: moveId("account", a.id), oldId: a.id, year: a.year, number: a.number, name: a.name, groupName: a.group, position: a.sort, retiredAt: retired, createdAt: at, updatedAt: at };
      }),
    );
  }
  if (plan.rates.add.length) {
    await tx.insert(receiptMileageRate).values(plan.rates.add.map((r) => ({ id: moveId("rate", r.id), oldId: r.id, startsOn: r.from, endsOn: r.to, rate: r.rate, createdAt: now, updatedAt: now })));
  }
  if (plan.church) await saveChurchPlaceTx(tx, plan.church, by);
  return { accounts: plan.accounts.add.length, rates: plan.rates.add.length, church: plan.church !== null, years };
}

export class MissingCopy extends Error {
  constructor() {
    super("A file didn't arrive. Start the move again with the same backup; it carries on.");
    this.name = "MissingCopy";
  }
}

/**
 * One person's rows, all or none. Every file they point at is already stored and checked. `plan` was made in this
 * transaction, after the lock.
 */
export async function applyPersonTx(tx: Tx, userId: string, person: OldPerson, plan: PersonPlan) {
  const problems = [...plan.problems];
  const stored = await storedCopies(tx, plan.files.map((f) => f.oldId));

  const fileRows: (typeof receiptFile.$inferInsert)[] = [];
  for (const f of plan.files) {
    const copy = (slot: "original" | "readable" | "thumbnail") => {
      if (!f.slots![slot]) return null;
      const found = stored.get(`${f.oldId}\n${slot}`);
      if (!found) throw new MissingCopy();
      return found.usable ? found : null;
    };
    const original = copy("original");
    const readable = copy("readable");
    const thumbnail = copy("thumbnail");
    if (!original) {
      problems.push("A file is not a JPEG, PNG, HEIC or PDF, so it did not move. Its receipt did.");
      continue;
    }
    const isPdf = original.type === "application/pdf";
    if (f.slots!.original === "original" && f.old.sha256 && f.old.sha256 !== original.sha256) problems.push("A file differs from what the old app recorded for it. It moved as it is in the backup.");
    fileRows.push({
      id: moveId("file", f.oldId),
      oldId: f.oldId,
      receiptId: f.receiptId,
      position: f.position,
      kind: isPdf ? "pdf" : "image",
      originalKey: original.key,
      readableKey: isPdf ? null : (readable?.key ?? null),
      thumbnailKey: thumbnail?.key ?? null,
      mediaType: original.type,
      sizeBytes: original.size,
      pages: isPdf ? f.pages : null,
      sha256: original.sha256,
      createdAt: f.createdAt ?? new Date(),
    });
  }

  for (const part of chunks(plan.receipts)) {
    await tx.insert(receipt).values(part.map(({ row }) => ({ ...row, id: moveId("receipt", row.oldId), ownerId: userId })));
  }
  const splits = plan.receipts.flatMap(({ row, splits }) => splits.map((s, position) => ({ id: uuidv7(), receiptId: moveId("receipt", row.oldId), position, ...s })));
  for (const part of chunks(splits)) await tx.insert(receiptSplit).values(part);
  const lines = plan.receipts.flatMap(({ row, lines }) => lines.map((l, position) => ({ id: uuidv7(), receiptId: moveId("receipt", row.oldId), position, ...l })));
  for (const part of chunks(lines)) await tx.insert(receiptLineItem).values(part);
  for (const part of chunks(fileRows)) await tx.insert(receiptFile).values(part);
  const keys = fileRows.flatMap((f) => [f.originalKey, f.readableKey, f.thumbnailKey]).filter((k): k is string => !!k);
  // A key once waiting to be deleted is in use again.
  for (const part of chunks(keys)) await tx.delete(storageDeletion).where(inArray(storageDeletion.storageKey, part));

  // One open hand-in for each day submitted, so finance can finish it.
  for (const day of handInDays(plan.receipts.map((r) => r.row))) {
    const base = `${person.id}:${userId}:${day.day}`;
    let handInId = moveId("handin", base);
    // Finance may have opened or exported the one made before: nothing is added to it.
    const [existing] = await tx.select({ id: receiptHandIn.id }).from(receiptHandIn).where(eq(receiptHandIn.id, handInId));
    if (existing) handInId = moveId("handin", `${base}:${day.oldIds[0]}`);
    await tx.insert(receiptHandIn).values({ id: handInId, ownerId: userId, handedInAt: day.handedInAt });
    await tx.insert(receiptHandInItem).values(day.oldIds.map((oldId) => ({ id: uuidv7(), handInId, ownerId: userId, receiptId: moveId("receipt", oldId) })));
  }

  for (const part of chunks(plan.trips)) await tx.insert(receiptTrip).values(part.map((t) => ({ ...t, id: moveId("trip", t.oldId), ownerId: userId })));
  const now = new Date();
  if (plan.usualTrips.length) await tx.insert(receiptUsualTrip).values(plan.usualTrips.map((u) => ({ ...u, id: moveId("usual", u.oldId), ownerId: userId, createdAt: now, updatedAt: now })));

  // What the person chose, for suggestions: with the receipts moved now, and those whose receipt the old app deleted.
  const moved = new Set(plan.receipts.map((r) => r.row.oldId));
  const choices = person.choices.flatMap((c) => {
    const chosen = plan.accountFor(c.chosenAccountId);
    if (!chosen || (c.receiptId !== null && !moved.has(c.receiptId))) return [];
    const at = c.createdAt && !Number.isNaN(Date.parse(c.createdAt)) ? new Date(c.createdAt) : now;
    return [
      {
        id: moveId("choice", c.id),
        ownerId: userId,
        receiptId: c.receiptId === null ? null : moveId("receipt", c.receiptId),
        vendorNormalized: c.vendorNormalized,
        suggestedAccountId: c.suggestedAccountId ? plan.accountFor(c.suggestedAccountId) : null,
        chosenAccountId: chosen,
        createdAt: at,
      },
    ];
  });
  for (const part of chunks(choices)) await tx.insert(receiptAccountChoice).values(part).onConflictDoNothing();

  const filled: string[] = [];
  if (Object.keys(plan.settings).length) {
    const set = { ...plan.settings, updatedAt: now };
    await tx.insert(receiptPerson).values({ userId, ...set }).onConflictDoUpdate({ target: receiptPerson.userId, set });
    if (plan.settings.homeLabel) filled.push("home");
    if (plan.settings.areaLabel) filled.push("area");
    if (plan.settings.roleTitle) filled.push("roleTitle");
  }

  return {
    receipts: plan.receipts.length,
    files: fileRows.length,
    trips: plan.trips.length,
    usualTrips: plan.usualTrips.length,
    handedIn: handInDays(plan.receipts.map((r) => r.row)).length,
    filled,
    problems,
  };
}

