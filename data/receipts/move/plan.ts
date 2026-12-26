import { and, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { auditEvent, user } from "../../core/schema";
import type { Db, Tx } from "../../platform/db";
import { listAccounts, listChartYears } from "../accounts";
import { listRates } from "../rates";
import { receipt, receiptAccount, receiptFile, receiptMileageRate, receiptPerson, receiptTrip, receiptUsualTrip } from "../schema";
import { readChurchPlace } from "../trips";
import {
  mapFile,
  mapReceipt,
  mapSettings,
  mapTrip,
  mapUsualTrip,
  moveId,
  planAccounts,
  planRates,
  receiptName,
  type MovedFile,
  type MovedReceipt,
  type MovedTrip,
  type MovedLine,
  type MovedSplit,
} from "./mapping";
import { FILE_VARIANTS, isEmptyDraft, type FileVariant, type OldFile, type OldPerson, type OldReceipt, type OldShared } from "./wire";

/**
 * What moving would do now (story 21.6): the backup's rows against what the portal already holds. Reads only. The check
 * before moving shows it, and the move does exactly it, inside its own transaction.
 */

export function chunks<T>(list: T[], size = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function inChunks<T, R>(ids: T[], read: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (const part of chunks(ids, 2000)) out.push(...(await read(part)));
  return out;
}

export const MOVE_ACTIONS = {
  fileStored: "receipt_move.file_stored",
  sharedMoved: "receipt_move.shared_moved",
  personMoved: "receipt_move.person_moved",
  takenBack: "receipt_move.taken_back",
} as const;

/** When the move was last taken back: nothing recorded before then still stands. */
export async function lastTakenBack(db: Db | Tx): Promise<Date> {
  const [row] = await db
    .select({ at: sql<string | null>`max(${auditEvent.occurredAt})` })
    .from(auditEvent)
    .where(and(eq(auditEvent.action, MOVE_ACTIONS.takenBack), eq(auditEvent.outcome, "allowed")));
  return row?.at ? new Date(row.at) : new Date(0);
}

export type StoredCopy = { key: string; sha256: string; size: number; type: string; usable: boolean };

/** The copies already stored and checked, by `oldFileId` and place. The record of the storing is the proof. */
export async function storedCopies(db: Db | Tx, oldFileIds: string[]): Promise<Map<string, StoredCopy>> {
  const since = await lastTakenBack(db);
  const rows = await inChunks(oldFileIds, (part) =>
    db
      .select({ recordId: auditEvent.recordId, details: auditEvent.details, at: auditEvent.occurredAt })
      .from(auditEvent)
      .where(and(eq(auditEvent.action, MOVE_ACTIONS.fileStored), eq(auditEvent.outcome, "allowed"), gt(auditEvent.occurredAt, since), inArray(sql`${auditEvent.details}->>'oldFileId'`, part))),
  );
  const out = new Map<string, StoredCopy>();
  for (const r of rows.sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const d = r.details as { oldFileId: string; slot: string; sha256: string; size: number; type: string; usable: boolean };
    out.set(`${d.oldFileId}\n${d.slot}`, { key: `receipts/${r.recordId}`, sha256: d.sha256, size: d.size, type: d.type, usable: d.usable });
  }
  return out;
}

export type PlannedFile = MovedFile & { old: OldFile; receiptId: string; isNewReceipt: boolean };
export type PlannedReceipt = { old: OldReceipt; row: MovedReceipt; splits: MovedSplit[]; lines: MovedLine[] };

export type PersonPlan = {
  receipts: PlannedReceipt[];
  /** Files to add, to the new receipts and to moved ones that lack them. */
  files: PlannedFile[];
  trips: MovedTrip[];
  usualTrips: NonNullable<ReturnType<typeof mapUsualTrip>["row"]>[];
  settings: ReturnType<typeof mapSettings>;
  accountFor: (oldId: string) => string | null;
  /** Each copy that has to be in storage before the move: what to read from the backup, and where it goes. */
  uploads: { fileId: string; slot: FileVariant; source: FileVariant }[];
  already: { receipts: number; trips: number };
  emptyDrafts: number;
  problems: string[];
};

/** The accounts moved before, the old app's id to the portal's. */
async function movedAccounts(db: Db | Tx): Promise<Map<string, string>> {
  const rows = await db.select({ id: receiptAccount.id, oldId: receiptAccount.oldId }).from(receiptAccount).where(isNotNull(receiptAccount.oldId));
  return new Map(rows.map((r) => [r.oldId!, r.id]));
}

/** `accounts` are the old app's; the ones the portal lacks count as there, since they are moved first. */
export async function planPerson(db: Db | Tx, userId: string, shared: OldShared, person: OldPerson, now: Date = new Date()): Promise<PersonPlan> {
  const portalAccounts = [];
  for (const y of await listChartYears(db)) portalAccounts.push(...(await listAccounts(db, y.year)));
  const { targets } = planAccounts(shared.accounts, portalAccounts, await movedAccounts(db));
  const accountFor = (oldId: string) => targets.get(oldId) ?? null;
  const problems: string[] = [];

  const oldReceipts = person.receipts.filter((r) => !isEmptyDraft(r));
  const receiptIds = oldReceipts.map((r) => r.id);
  const there = await inChunks(receiptIds, (part) =>
    db.select({ id: receipt.id, oldId: receipt.oldId, ownerId: receipt.ownerId, createdAt: receipt.createdAt, updatedAt: receipt.updatedAt }).from(receipt).where(inArray(receipt.oldId, part)),
  );
  const thereByOld = new Map(there.map((r) => [r.oldId!, r]));
  const haveFiles = new Set(
    (await inChunks(oldReceipts.flatMap((r) => r.files.map((f) => f.id)), (part) => db.select({ oldId: receiptFile.oldId }).from(receiptFile).where(inArray(receiptFile.oldId, part)))).map((r) => r.oldId!),
  );

  // Something its owner deleted in the portal is not brought back by a second run.
  const candidates = [
    ...receiptIds.map((i) => moveId("receipt", i)),
    ...person.trips.map((t) => moveId("trip", t.id)),
    ...person.usualTrips.map((t) => moveId("usual", t.id)),
  ];
  const deleted = new Set(
    (
      await inChunks(candidates, (part) =>
        db
          .select({ id: auditEvent.recordId })
          .from(auditEvent)
          .where(and(inArray(auditEvent.action, ["receipt.deleted", "receipt_trip.deleted", "receipt_usual_trip.removed"]), eq(auditEvent.outcome, "allowed"), inArray(auditEvent.recordId, part))),
      )
    ).map((r) => r.id),
  );

  const receipts: PlannedReceipt[] = [];
  const files: PlannedFile[] = [];
  let alreadyReceipts = 0;
  let deletedReceipts = 0;
  let elsewhere = 0;
  for (const old of oldReceipts) {
    const found = thereByOld.get(old.id);
    if (found && found.ownerId !== userId) {
      elsewhere++;
      continue;
    }
    if (!found && deleted.has(moveId("receipt", old.id))) {
      deletedReceipts++;
      continue;
    }
    const mapped = found ? null : mapReceipt(old, accountFor, now);
    if (mapped) {
      receipts.push({ old, row: mapped.row, splits: mapped.splits, lines: mapped.lines });
      problems.push(...mapped.problems);
    } else alreadyReceipts++;
    const missing = old.files.filter((f) => !haveFiles.has(f.id));
    if (!missing.length) continue;
    const planned = missing.map((f) => ({ ...mapFile(f, receiptName(old)), old: f, receiptId: found?.id ?? moveId("receipt", old.id), isNewReceipt: !found }));
    if (found && found.updatedAt.getTime() !== found.createdAt.getTime()) {
      if (planned.some((p) => p.slots)) problems.push(`${receiptName(old)}: it was changed in the portal, so the files it lacks there are not added.`);
      continue;
    }
    for (const p of planned) problems.push(...p.problems);
    files.push(...planned.filter((p) => p.slots));
  }

  const oldTripIds = person.trips.map((t) => t.id);
  const haveTrips = new Map(
    (await inChunks(oldTripIds, (part) => db.select({ oldId: receiptTrip.oldId, ownerId: receiptTrip.ownerId }).from(receiptTrip).where(inArray(receiptTrip.oldId, part)))).map((r) => [r.oldId!, r.ownerId]),
  );
  const trips: MovedTrip[] = [];
  let alreadyTrips = 0;
  let deletedTrips = 0;
  for (const t of person.trips) {
    const owner = haveTrips.get(t.id);
    if (owner !== undefined) {
      if (owner === userId) alreadyTrips++;
      else elsewhere++;
      continue;
    }
    if (deleted.has(moveId("trip", t.id))) {
      deletedTrips++;
      continue;
    }
    const mapped = mapTrip(t, person.settings, now);
    problems.push(...mapped.problems);
    if (mapped.row) trips.push(mapped.row);
  }
  if (elsewhere) problems.push(`${elsewhere} of these were already moved to another person in the portal. They stay there.`);
  if (deletedReceipts || deletedTrips) problems.push(`${deletedReceipts + deletedTrips} moved before were then deleted in the portal. They are not brought back.`);

  const portalUsual = await db.select({ label: receiptUsualTrip.label, oldId: receiptUsualTrip.oldId }).from(receiptUsualTrip).where(eq(receiptUsualTrip.ownerId, userId));
  const taken = new Set(portalUsual.map((u) => u.label.toLowerCase()));
  const oldUsualThere = new Set(
    (await inChunks(person.usualTrips.map((u) => u.id), (part) => db.select({ oldId: receiptUsualTrip.oldId }).from(receiptUsualTrip).where(inArray(receiptUsualTrip.oldId, part)))).map((r) => r.oldId!),
  );
  const usualTrips: PersonPlan["usualTrips"] = [];
  for (const u of person.usualTrips) {
    if (oldUsualThere.has(u.id) || deleted.has(moveId("usual", u.id))) continue;
    const mapped = mapUsualTrip(u, person.settings);
    problems.push(...mapped.problems);
    if (!mapped.row) continue;
    if (taken.has(mapped.row.label.toLowerCase())) {
      problems.push(`Usual trip "${mapped.row.label}": there is already one by that name in the portal. That one stays.`);
      continue;
    }
    taken.add(mapped.row.label.toLowerCase());
    usualTrips.push(mapped.row);
  }

  const [mine] = await db.select({ homeLabel: receiptPerson.homeLabel, areaLabel: receiptPerson.areaLabel, roleTitle: receiptPerson.roleTitle }).from(receiptPerson).where(eq(receiptPerson.userId, userId));

  return {
    receipts,
    files,
    trips,
    usualTrips,
    settings: mapSettings(person.settings, mine ?? null),
    accountFor,
    uploads: files.flatMap((f) => FILE_VARIANTS.flatMap((slot) => (f.slots![slot] ? [{ fileId: f.oldId, slot, source: f.slots![slot]! }] : []))),
    already: { receipts: alreadyReceipts, trips: alreadyTrips },
    emptyDrafts: person.receipts.length - oldReceipts.length,
    problems,
  };
}

export async function planShared(db: Db | Tx, shared: OldShared) {
  const portalAccounts = [];
  for (const y of await listChartYears(db)) portalAccounts.push(...(await listAccounts(db, y.year)));
  const accounts = planAccounts(shared.accounts, portalAccounts, await movedAccounts(db));
  const movedRates = await db.select({ oldId: receiptMileageRate.oldId }).from(receiptMileageRate).where(isNotNull(receiptMileageRate.oldId));
  const rates = planRates(shared.rates, await listRates(db), new Set(movedRates.map((r) => r.oldId!)));
  const church = shared.church && !(await readChurchPlace(db)) ? shared.church : null;
  return { accounts, rates, church, problems: [...accounts.problems, ...rates.problems] };
}

export async function personExists(db: Db | Tx, userId: string): Promise<boolean> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
  return !!row;
}
