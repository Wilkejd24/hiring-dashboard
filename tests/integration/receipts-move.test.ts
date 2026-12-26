// Moving receipts in from the old app.

import { eq } from "drizzle-orm";
import initSqlJs from "sql.js";
import { describe, expect, it } from "vitest";
import { deleteReceipt } from "@/data/access/receipts-add";
import { checkMovePerson, checkMoveShared, compareMovePerson, getMovePage, moveShared, movePerson, planMoveFiles, storeMoveFile, takeBackMove, verifyMovedFiles } from "@/data/access/receipts-move";
import { getDb } from "@/data/platform/db";
import { openBackup, type SqlJs } from "@/data/receipts/move/backup";
import { receipt, receiptAccount, receiptFile, receiptHandIn, receiptHandInItem, receiptMileageRate, receiptPerson, receiptTrip } from "@/data/receipts/schema";
import { HEIC, jpeg, OLD, oldBackup, PDF, storyTables } from "../fixtures/old-backup";
import { auditEvents, giveReceiptsTo } from "./helpers";
import {
  admin,
  sam,
  lee,
  finance,
  staff,
  files,
  unwrap,
  addLee,
  portalChart,
  open,
  request,
  sendFiles,
  move,
  compare,
  stored,
  receiptsByOld,
  snapshot,
  setUpFile,
} from "./receipts-move-setup";

setUpFile();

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
    await giveReceiptsTo("everyone");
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
