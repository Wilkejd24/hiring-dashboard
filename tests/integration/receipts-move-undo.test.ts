// Taking a move back.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { addReceiptFile, deleteReceipt } from "@/data/access/receipts-add";
import { handIn } from "@/data/access/receipts-hand-in";
import { getMovePage, takeBackMove, verifyMovedFiles } from "@/data/access/receipts-move";
import { storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { receipt, receiptAccount, receiptChartYear, receiptFile, receiptSettings } from "@/data/receipts/schema";
import { jpeg, OLD } from "../fixtures/old-backup";
import { giveReceiptsTo } from "./helpers";
import { admin, sam, files, unwrap, portalChart, open, move, compare, receiptsByOld, snapshot, setUpFile } from "./receipts-move-setup";

setUpFile();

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
    await giveReceiptsTo("admins");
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
    await giveReceiptsTo("everyone");
    const moved = (await receiptsByOld()).get("r-new")!;
    const small = jpeg(8).slice(0, jpeg(8).length - 1);
    unwrap(await addReceiptFile(sam, { receiptId: moved.id, fileId: uuidv7(), append: true, last: true, original: jpeg(7), readable: jpeg(8), print: small, thumbnail: jpeg(9) }));
    await giveReceiptsTo("admins");

    expect(unwrap(await takeBackMove(admin))).toMatchObject({ kept: 1 });
    const printed = files.keys().filter((k) => k.startsWith("print/"));
    expect(printed).toHaveLength(1);
    expect(files.keys()).toContain(printed[0]!.replace("print/", "receipts/"));

    // And deleting the receipt takes the print copy with it.
    await giveReceiptsTo("everyone");
    unwrap(await deleteReceipt(sam, moved.id));
    expect(files.keys()).toEqual([]);
  });

  it("is refused once receipts is open to everyone", async () => {
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    await giveReceiptsTo("everyone");
    expect((await getMovePage(admin)).othersUse).toBe(true);
    expect(await takeBackMove(admin)).toMatchObject({ ok: false, error: { code: "open" } });
    expect((await snapshot()).receipts).toHaveLength(6);
  });

  it("lets a handed-in moved receipt still be handled like any other", async () => {
    await portalChart();
    const backup = await open();
    await move(backup, [[OLD.sam.id, sam]]);
    await giveReceiptsTo("everyone");
    const toHandIn = (await receiptsByOld()).get("r-new")!;
    unwrap(await handIn(sam, { receiptIds: [toHandIn.id], tripIds: [], totalCents: 4210 }));
    expect((await receiptsByOld()).get("r-new")!.state).toBe("handed_in");
  });
});
