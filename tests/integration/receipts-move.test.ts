// Story 21.6: moving from the old receipt app, on the server. The backup is read by the browser's own code. Every
// person, shop, place, amount and file is made up.
import { asc, eq } from "drizzle-orm";
import initSqlJs from "sql.js";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { UserActor } from "@/src/access";
import { addReceiptFile, deleteReceipt } from "@/src/access/receipts-add";
import { handIn } from "@/src/access/receipts-hand-in";
import {
  checkMovePerson,
  checkMoveShared,
  compareMovePerson,
  getMovePage,
  moveShared,
  movePerson,
  planMoveFiles,
  storeMoveFile,
  takeBackMove,
  verifyMovedFiles,
} from "@/src/access/receipts-move";
import { addAccount, addChartYear, setReceiptsOpenTo } from "@/src/access/receipts-setup";
import { setFinanceAccess } from "@/src/access/users";
import { storageDeletion } from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { openBackup, type SqlJs } from "@/src/receipts/move/backup";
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
  receiptTrip,
  receiptUsualTrip,
} from "@/src/receipts/schema";
import { HEIC, jpeg, OLD, oldBackup, PDF, storyTables } from "../fixtures/old-backup";
import { actorFor, addUser, auditEvents, resetDatabase } from "./helpers";

let admin: UserActor, sam: UserActor, lee: UserActor, finance: UserActor, staff: UserActor;
let files: ReturnType<typeof memoryFileStore>;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

beforeEach(async () => {
  await resetDatabase();
  files = memoryFileStore();
  setFileStoreForTests(files);
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: OLD.sam.email, name: OLD.sam.name, appRole: "staff" }));
  staff = actorFor(await addUser({ email: "other@example.org", name: "Otto Other", appRole: "staff" }));
  const money = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
  await setFinanceAccess(admin, money.id, true);
  finance = actorFor({ ...money, financeAccess: true });
});
afterEach(() => setFileStoreForTests(null));

async function addLee() {
  lee = actorFor(await addUser({ email: OLD.lee.email, name: OLD.lee.name, appRole: "staff" }));
}

/** The portal's own 5120, under another name than the old app's. */
async function portalChart() {
  unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
  return unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
}

async function open(options: { later?: boolean } = {}) {
  const made = storyTables(options);
  return openBackup(new Blob([await oldBackup(made.tables, made.files)]), () => initSqlJs() as Promise<SqlJs>);
}
type Backup = Awaited<ReturnType<typeof open>>;

const request = (backup: Backup, oldUser: string, userId: string) =>
  JSON.stringify({ userId, shared: backup.data.shared, person: backup.data.people.find((p) => p.id === oldUser)! });

async function sendFiles(backup: Backup, oldUser: string, userId: string, stopAfter = Infinity) {
  const { needed } = unwrap(await planMoveFiles(admin, request(backup, oldUser, userId)));
  for (const [i, n] of needed.entries()) {
    if (i >= stopAfter) return needed.length;
    unwrap(await storeMoveFile(admin, { fileId: n.fileId, slot: n.slot, bytes: (await backup.read(n.fileId, n.source))! }));
  }
  return needed.length;
}

/** What the page does for the people chosen. */
async function move(backup: Backup, who: [string, UserActor][]) {
  unwrap(await moveShared(admin, JSON.stringify(backup.data.shared)));
  const out = [];
  for (const [oldUser, actor] of who) {
    await sendFiles(backup, oldUser, actor.userId);
    out.push(unwrap(await movePerson(admin, request(backup, oldUser, actor.userId))));
  }
  return out;
}

const compare = async (backup: Backup, oldUser: string, userId: string) => unwrap(await compareMovePerson(admin, request(backup, oldUser, userId)));

const stored = async (key: string) => new Uint8Array(await new Response((await files.get(key))!.body).arrayBuffer());

const receiptsByOld = async () => new Map((await getDb().select().from(receipt)).map((r) => [r.oldId!, r]));

async function snapshot() {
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

describe("moving", () => {
  it("checks first, writing nothing, and names what does not fit", async () => {
    await portalChart();
    const backup = await open();
    const shared = unwrap(await checkMoveShared(admin, JSON.stringify(backup.data.shared)));
    expect([shared.accounts, shared.rates, shared.church]).toEqual([2, 2, true]);
    expect(shared.problems.join("\n")).toContain("5120");

    const check = unwrap(await checkMovePerson(admin, request(backup, OLD.sam.id, sam.userId)));
    expect(check.adds).toEqual({ receipts: 6, files: 5, trips: 4, usualTrips: 1 });
    expect(check.years.map((y) => [y.year, y.receipts, y.cents, y.trips])).toEqual([
      ["2026", 5, 4210 + 1800 + 2000 + 3000 + 5000, 3],
      ["2025", 1, 6000, 1],
    ]);
    expect(check.years[0]).toMatchObject({ toHandIn: 1, drafts: 1, handedIn: 2, paidBack: 1, tripsHandedIn: 2, tripsToHandIn: 1 });
    expect(await snapshot()).toMatchObject({ receipts: [], trips: [], handIns: [], rates: [] });
    expect(files.keys()).toEqual([]);
  });

  it("moves every state, the splits, the HEIC and the PDF, and the totals come out the same", async () => {
    const office = await portalChart();
    await addLee();
    const backup = await open();
    const [samMoved] = await move(backup, [
      [OLD.sam.id, sam],
      [OLD.lee.id, lee],
    ]);
    expect(samMoved).toMatchObject({ receipts: 6, files: 5, trips: 4, usualTrips: 1 });

    const rows = await receiptsByOld();
    expect(["r-new", "r-draft", "r-in-own", "r-in-card", "r-paid", "r-done"].map((id) => [id, rows.get(id)!.state, rows.get(id)!.paidBy, rows.get(id)!.draft])).toEqual([
      ["r-new", "to_hand_in", "own", false],
      ["r-draft", "to_hand_in", "own", true],
      ["r-in-own", "handed_in", "own", false],
      ["r-in-card", "handed_in", "church_card", false],
      ["r-paid", "paid_back", "own", false],
      ["r-done", "done", "church_card", false],
    ]);
    expect(rows.get("r-new")!.ownerId).toBe(sam.userId);
    expect(rows.get("r-lee")!.ownerId).toBe(lee.userId);
    // No AI reads a moved receipt.
    expect((await getDb().select().from(receipt)).every((r) => r.readingState === "ok" || r.readingState === "skipped")).toBe(true);

    // One open hand-in for the day, holding both.
    const handIns = await getDb().select().from(receiptHandIn);
    expect(handIns.map((h) => [h.ownerId, h.state])).toEqual([[sam.userId, "open"]]);
    expect((await getDb().select().from(receiptHandInItem)).map((i) => i.receiptId).sort()).toEqual([rows.get("r-in-own")!.id, rows.get("r-in-card")!.id].sort());

    // Stored untouched.
    const moved = new Map((await getDb().select().from(receiptFile)).map((f) => [f.oldId!, f]));
        expect(await stored(moved.get("f-r-new")!.originalKey)).toEqual(jpeg(1));
    expect(await stored(moved.get("f-r-new")!.thumbnailKey!)).toEqual(jpeg(201));
    expect(await stored(moved.get("f-r-draft")!.originalKey)).toEqual(HEIC);
    expect(await stored(moved.get("f-r-draft")!.readableKey!)).toEqual(jpeg(101));
    expect(await stored(moved.get("f-r-in-own")!.originalKey)).toEqual(PDF);
    expect(moved.get("f-r-in-own")).toMatchObject({ kind: "pdf", readableKey: null });
    expect(moved.has("f-r-in-card")).toBe(false);

    // The portal's account stays as it was; only the missing ones were added.
    const accounts = await getDb().select().from(receiptAccount);
    expect(accounts.find((a) => a.id === office)!.name).toBe("Office supplies");
    expect(accounts).toHaveLength(3);
    const trips = new Map((await getDb().select().from(receiptTrip)).map((t) => [t.oldId!, t.state]));
    expect([trips.get("t-early"), trips.get("t-midnight-in"), trips.get("t-midnight-out")]).toEqual(["handed_in", "handed_in", "to_hand_in"]);
    const [person] = await getDb().select().from(receiptPerson).where(eq(receiptPerson.userId, sam.userId));
    expect(person).toMatchObject({ homeLabel: "5 Elm Court, Springfield", roleTitle: "Youth Leader" });

    const mine = await compare(backup, OLD.sam.id, sam.userId);
    for (const y of mine.years) expect({ ...y.new, files: 0 }).toEqual({ ...y.old, files: 0 });
    // The one file the backup lacks is the one difference.
    expect(mine.same).toBe(false);
    expect(mine.differences).toHaveLength(1);
    expect((await compare(backup, OLD.lee.id, lee.userId)).same).toBe(true);
    expect(unwrap(await verifyMovedFiles(admin, mine.fileIds))).toEqual({ checked: 5, bad: 0 });
    await files.put(moved.get("f-r-new")!.originalKey, jpeg(99), { contentType: "image/jpeg", size: jpeg(99).length });
    expect(unwrap(await verifyMovedFiles(admin, mine.fileIds))).toEqual({ checked: 5, bad: 1 });
  });

  it("moves a person left out later, and a second run adds what is new and changes nothing", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    expect((await receiptsByOld()).has("r-lee")).toBe(false);

    // Edited in the portal since.
    await getDb().update(receipt).set({ vendor: "Changed here", updatedAt: new Date() }).where(eq(receipt.oldId, "r-new"));
    const before = await snapshot();
    await addLee();
    const later = await open({ later: true });
    const [again, leeMoved] = await move(later, [
      [OLD.sam.id, sam],
      [OLD.lee.id, lee],
    ]);
    expect(again).toMatchObject({ receipts: 1, files: 1, trips: 1, usualTrips: 0 });
    expect(leeMoved).toMatchObject({ receipts: 1, files: 1, trips: 1 });
    const after = await snapshot();
    for (const row of before.receipts) expect(after.receipts.find((r) => r.id === row.id)).toEqual(row);
    for (const row of before.trips) expect(after.trips.find((r) => r.id === row.id)).toEqual(row);
    for (const row of before.files) expect(after.files.find((r) => r.id === row.id)).toEqual(row);
    expect([after.accounts.length, after.rates.length, after.handIns.length]).toEqual([before.accounts.length, before.rates.length, before.handIns.length]);

    const third = await move(later, [[OLD.sam.id, sam]]);
    expect(third[0]).toMatchObject({ receipts: 0, files: 0, trips: 0, usualTrips: 0 });
    expect(await snapshot()).toEqual(after);
  });

  it("still runs after a moved rate or account was edited, and adds no late receipt to a hand-in already there", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    await getDb().update(receiptMileageRate).set({ startsOn: "2020-01-01", endsOn: "2020-12-31", updatedAt: new Date() }).where(eq(receiptMileageRate.oldId, "m-2025"));
    await getDb().update(receiptAccount).set({ number: "9999", updatedAt: new Date() }).where(eq(receiptAccount.oldId, "a-food"));
    const [first] = await getDb().select().from(receiptHandIn);
    const made = storyTables();
    made.tables.expenses!.push({ ...made.tables.expenses!.find((e) => e.id === "r-in-own")!, id: "r-same-day" });
    const later = await openBackup(new Blob([await oldBackup(made.tables, made.files)]), () => initSqlJs() as Promise<SqlJs>);
    const [again] = await move(later, [[OLD.sam.id, sam]]);
    expect(again).toMatchObject({ receipts: 1 });
    expect((await getDb().select().from(receiptMileageRate)).length).toBe(2);
    expect((await getDb().select().from(receiptAccount)).length).toBe(3);
    const added = (await receiptsByOld()).get("r-same-day")!;
    const [item] = await getDb().select().from(receiptHandInItem).where(eq(receiptHandInItem.receiptId, added.id));
    expect(item!.handInId).not.toBe(first!.id);
  });

  it("keeps a moved rate that a remaining trip is priced by", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    await getDb().update(receiptTrip).set({ purpose: "Changed here", updatedAt: new Date() }).where(eq(receiptTrip.oldId, "t-midnight-out"));
    unwrap(await takeBackMove(admin));
    expect((await getDb().select().from(receiptMileageRate)).map((r) => r.oldId)).toEqual(["m-2026"]);
  });

  it("carries on after a run that stopped halfway", async () => {
    const backup = await open();
    unwrap(await moveShared(admin, JSON.stringify(backup.data.shared)));
    const all = await sendFiles(backup, OLD.sam.id, sam.userId, 4);
    // Nothing of the person is in the portal, and moving now says a file is missing.
    const early = await movePerson(admin, request(backup, OLD.sam.id, sam.userId));
    expect(early).toMatchObject({ ok: false, error: { code: "missing_file" } });
    expect((await snapshot()).receipts).toEqual([]);
    expect(await sendFiles(backup, OLD.sam.id, sam.userId)).toBe(all - 4);
    expect(unwrap(await movePerson(admin, request(backup, OLD.sam.id, sam.userId)))).toMatchObject({ receipts: 6, files: 5 });
  });

  it("does not bring back what was deleted in the portal, or give one person's records to another", async () => {
    await addLee();
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    unwrap(await setReceiptsOpenTo(admin, "everyone"));
    unwrap(await deleteReceipt(sam, (await receiptsByOld()).get("r-new")!.id));
    const [again] = await move(backup, [[OLD.sam.id, sam]]);
    expect(again).toMatchObject({ receipts: 0 });
    expect(again!.problems.join(" ")).toContain("not brought back");
    const [toLee] = await move(backup, [[OLD.sam.id, lee]]);
    expect(toLee).toMatchObject({ receipts: 0, trips: 0 });
    expect(toLee!.problems.join(" ")).toContain("another person");
  });

  it("stores nothing that is not the kind of file it should be, and moves the receipt anyway", async () => {
    const made = storyTables();
    made.files["files/me/r-new/f-r-new/original.jpg"] = new TextEncoder().encode("<html>not a picture</html>");
    const backup = await openBackup(new Blob([await oldBackup(made.tables, made.files)]), () => initSqlJs() as Promise<SqlJs>);
    const [moved] = await move(backup, [[OLD.sam.id, sam]]);
    expect(moved).toMatchObject({ receipts: 6, files: 4 });
    expect(moved!.problems.join(" ")).toContain("did not move");
    for (const key of files.keys()) expect(new TextDecoder().decode(await stored(key))).not.toContain("<html>");
  });

  it("refuses what it can't read, and people who are not there", async () => {
    const backup = await open();
    expect(await checkMovePerson(admin, "not json")).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await checkMovePerson(admin, JSON.stringify({ userId: sam.userId, shared: {}, person: {} }))).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await movePerson(admin, request(backup, OLD.sam.id, "00000000-0000-0000-0000-000000000000"))).toMatchObject({ ok: false, error: { code: "no_person" } });
    expect(await storeMoveFile(admin, { fileId: "f", slot: "other", bytes: jpeg(1) })).toMatchObject({ ok: false });
    expect(await storeMoveFile(admin, { fileId: "f", slot: "thumbnail", bytes: new Uint8Array(2_000_000) })).toMatchObject({ ok: false, error: { code: "too_large" } });
  });

  it("is for admins only, on every step, and refusing finance is recorded", async () => {
    const backup = await open();
    const raw = request(backup, OLD.sam.id, sam.userId);
    const shared = JSON.stringify(backup.data.shared);
    for (const who of [finance, staff, sam, null]) {
      const results = await Promise.all([
        checkMoveShared(who, shared),
        checkMovePerson(who, raw),
        moveShared(who, shared),
        planMoveFiles(who, raw),
        storeMoveFile(who, { fileId: "f-r-new", slot: "original", bytes: jpeg(1) }),
        movePerson(who, raw),
        compareMovePerson(who, raw),
        verifyMovedFiles(who, []),
        takeBackMove(who),
      ]);
      expect(results.map((r) => r.ok)).toEqual(results.map(() => false));
      await expect(getMovePage(who)).rejects.toThrow();
    }
    expect((await snapshot()).receipts).toEqual([]);
    expect(files.keys()).toEqual([]);
    const recorded = (await auditEvents()).filter((e) => e.outcome === "refused" && e.actorUserId === finance.userId).map((e) => e.action);
    expect(recorded).toHaveLength(10);
    expect(recorded).toContain("receipt_move.viewed");
    expect(recorded).toContain("receipt_move.person_moved");
    expect((await getMovePage(admin)).people.length).toBeGreaterThan(0);
  });

  it("records ids and counts only", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    await compare(backup, OLD.sam.id, sam.userId);
    unwrap(await takeBackMove(admin));
    const text = JSON.stringify((await auditEvents()).filter((e) => e.action.startsWith("receipt_move")).map((e) => e.details));
    expect(text).not.toMatch(/Lantern|Kettle|Springfield|Steeple|Elm Court|Maple|Shoebox|example\.org|Hospital|\.jpg|\.pdf|4210/i);
  });
});

describe("taking it back", () => {
  it("removes what was moved, files included, and leaves the portal as it was", async () => {
    await portalChart();
    const backup = await open();
    const before = await snapshot();
    await move(backup, [[OLD.sam.id, sam]]);
    const page = await getMovePage(admin);
    expect(page.counts).toMatchObject({ receipts: 6, trips: 4, usualTrips: 1, kept: 0 });
    expect(page.counts.setup).toBeGreaterThan(0);

    expect(unwrap(await takeBackMove(admin))).toMatchObject({ receipts: 6, trips: 4, usualTrips: 1, kept: 0 });
    expect(await snapshot()).toEqual(before);
    expect(files.keys()).toEqual([]);
    expect(await getDb().select().from(storageDeletion)).toEqual([]);
    expect((await getDb().select().from(receiptChartYear)).map((y) => y.year)).toEqual([2026]);
    expect((await getDb().select().from(receiptSettings))[0]?.churchLabel ?? null).toBeNull();

    // And it can be moved again.
    const [again] = await move(backup, [[OLD.sam.id, sam]]);
    expect(again).toMatchObject({ receipts: 6, files: 5, trips: 4 });
    expect(unwrap(await verifyMovedFiles(admin, (await compare(backup, OLD.sam.id, sam.userId)).fileIds))).toEqual({ checked: 5, bad: 0 });
  });

  it("keeps what somebody changed or handed in since, with its file and account", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    unwrap(await setReceiptsOpenTo(admin, "admins"));
    await getDb().update(receipt).set({ vendor: "Changed here", updatedAt: new Date() }).where(eq(receipt.oldId, "r-in-own"));
    // Sam hands in what was waiting.
    const open_ = (await receiptsByOld()).get("r-new")!;
    await getDb().update(receipt).set({ state: "handed_in", updatedAt: new Date() }).where(eq(receipt.id, open_.id));

    const counts = unwrap(await takeBackMove(admin));
    expect(counts).toMatchObject({ receipts: 4, kept: 2 });
    const left = await receiptsByOld();
    expect([...left.keys()].sort()).toEqual(["r-in-own", "r-new"]);
    const kept = await getDb().select().from(receiptFile);
    expect(kept).toHaveLength(2);
    for (const f of kept) expect(files.keys()).toContain(f.originalKey);
    // The accounts its splits use stay.
    expect((await getDb().select().from(receiptAccount)).map((a) => a.number).sort()).toEqual(["5120", "5600"]);
  });

  it("leaves a photo added since the move, and its print copy, with the receipt it keeps", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    unwrap(await setReceiptsOpenTo(admin, "everyone"));
    const moved = (await receiptsByOld()).get("r-new")!;
    const small = jpeg(8).slice(0, jpeg(8).length - 1);
    unwrap(await addReceiptFile(sam, { receiptId: moved.id, fileId: uuidv7(), append: true, last: true, original: jpeg(7), readable: jpeg(8), print: small, thumbnail: jpeg(9) }));
    unwrap(await setReceiptsOpenTo(admin, "admins"));

    expect(unwrap(await takeBackMove(admin))).toMatchObject({ kept: 1 });
    const printed = files.keys().filter((k) => k.startsWith("print/"));
    expect(printed).toHaveLength(1);
    expect(files.keys()).toContain(printed[0]!.replace("print/", "receipts/"));

    // And deleting the receipt takes the print copy with it.
    unwrap(await setReceiptsOpenTo(admin, "everyone"));
    unwrap(await deleteReceipt(sam, moved.id));
    expect(files.keys()).toEqual([]);
  });

  it("is refused once receipts is open to everyone", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    unwrap(await setReceiptsOpenTo(admin, "everyone"));
    expect((await getMovePage(admin)).openToEveryone).toBe(true);
    expect(await takeBackMove(admin)).toMatchObject({ ok: false, error: { code: "open" } });
    expect((await snapshot()).receipts).toHaveLength(6);
  });

  it("lets a handed-in moved receipt still be handled like any other", async () => {
    await portalChart();
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    unwrap(await setReceiptsOpenTo(admin, "everyone"));
    const toHandIn = (await receiptsByOld()).get("r-new")!;
    unwrap(await handIn(sam, { receiptIds: [toHandIn.id], tripIds: [], totalCents: 4210 }));
    expect((await receiptsByOld()).get("r-new")!.state).toBe("handed_in");
  });
});
