// Shared setup for the tests of moving old receipts.

// Story 21.6: moving from the old receipt app, on the server. The backup is read by the browser's own code. Every
// person, shop, place, amount and file is made up.

import { asc } from "drizzle-orm";
import initSqlJs from "sql.js";
import { afterEach, beforeEach } from "vitest";
import type { UserActor } from "@/data/access";
import { compareMovePerson, moveShared, movePerson, planMoveFiles, storeMoveFile } from "@/data/access/receipts-move";
import { addAccount, addChartYear } from "@/data/access/receipts-setup";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { openBackup, type SqlJs } from "@/data/receipts/move/backup";
import {
  receipt,
  receiptAccount,
  receiptAccountChoice,
  receiptFile,
  receiptHandIn,
  receiptHandInItem,
  receiptMileageRate,
  receiptPerson,
  receiptTrip,
  receiptUsualTrip,
} from "@/data/receipts/schema";
import { OLD, oldBackup, storyTables } from "../fixtures/old-backup";
import { actorFor, addUser, resetDatabase, setFinance } from "./helpers";

export let admin: UserActor, sam: UserActor, lee: UserActor, finance: UserActor, staff: UserActor;

export let files: ReturnType<typeof memoryFileStore>;

export const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

export async function addLee() {
  lee = actorFor(await addUser({ email: OLD.lee.email, name: OLD.lee.name, appRole: "staff" }));
}

/** The portal's own 5120, under another name than the old app's. */
export async function portalChart() {
  unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
  return unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
}

export async function open(options: { later?: boolean } = {}) {
  const made = storyTables(options);
  return openBackup(new Blob([await oldBackup(made.tables, made.files)]), () => initSqlJs() as Promise<SqlJs>);
}

export type Backup = Awaited<ReturnType<typeof open>>;

export const request = (backup: Backup, oldUser: string, userId: string) =>
  JSON.stringify({ userId, shared: backup.data.shared, person: backup.data.people.find((p) => p.id === oldUser)! });

export async function sendFiles(backup: Backup, oldUser: string, userId: string, stopAfter = Infinity) {
  const { needed } = unwrap(await planMoveFiles(admin, request(backup, oldUser, userId)));
  for (const [i, n] of needed.entries()) {
    if (i >= stopAfter) return needed.length;
    unwrap(await storeMoveFile(admin, { fileId: n.fileId, slot: n.slot, bytes: (await backup.read(n.fileId, n.source))! }));
  }
  return needed.length;
}

/** What the page does for the people chosen. */
export async function move(backup: Backup, who: [string, UserActor][]) {
  unwrap(await moveShared(admin, JSON.stringify(backup.data.shared)));
  const out = [];
  for (const [oldUser, actor] of who) {
    await sendFiles(backup, oldUser, actor.userId);
    out.push(unwrap(await movePerson(admin, request(backup, oldUser, actor.userId))));
  }
  return out;
}

export const compare = async (backup: Backup, oldUser: string, userId: string) => unwrap(await compareMovePerson(admin, request(backup, oldUser, userId)));

export const stored = async (key: string) => new Uint8Array(await new Response((await files.get(key))!.body).arrayBuffer());

export const receiptsByOld = async () => new Map((await getDb().select().from(receipt)).map((r) => [r.oldId!, r]));

export async function snapshot() {
  const db = getDb();
  return {
    receipts: await db.select().from(receipt).orderBy(asc(receipt.id)),
    files: await db.select().from(receiptFile).orderBy(asc(receiptFile.id)),
    trips: await db.select().from(receiptTrip).orderBy(asc(receiptTrip.id)),
    usual: await db.select().from(receiptUsualTrip).orderBy(asc(receiptUsualTrip.id)),
    handIns: await db.select().from(receiptHandIn).orderBy(asc(receiptHandIn.id)),
    items: (await db.select().from(receiptHandInItem)).length,
    accounts: await db.select().from(receiptAccount).orderBy(asc(receiptAccount.id)),
    rates: await db.select().from(receiptMileageRate).orderBy(asc(receiptMileageRate.id)),
    choices: (await db.select().from(receiptAccountChoice)).length,
    people: await db.select().from(receiptPerson).orderBy(asc(receiptPerson.userId)),
  };
}

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    files = memoryFileStore();
    setFileStoreForTests(files);
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    sam = actorFor(await addUser({ email: OLD.sam.email, name: OLD.sam.name, appRole: "staff" }));
    staff = actorFor(await addUser({ email: "other@example.org", name: "Otto Other", appRole: "staff" }));
    const money = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
    await setFinance(money.id, true);
    finance = actorFor({ ...money, financeAccess: true });
  });

  afterEach(() => setFileStoreForTests(null));
}
