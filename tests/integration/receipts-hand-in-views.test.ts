// Who sees a hand-in, and its PDF and spreadsheet.

import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { GET as financeExport } from "@/app/(staff)/receipts/finance/export/route";
import { GET as financeFile } from "@/app/(staff)/receipts/finance/files/[fileId]/route";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import { AccessRefusedError } from "@/data/access";
import { addReceiptFile, getReceiptView, saveReceipt } from "@/data/access/receipts-add";
import {
  countWaiting,
  findHandedInFile,
  getFinance,
  getFinanceExport,
  getFinanceHandIn,
  getHandInScreen,
  getHandInSummary,
  getMyExport,
  type ExportReceipt,
  handIn,
  markPaidBack,
  sendBack,
  setReceiptAccount,
  takeBack,
  undoPaidBack,
} from "@/data/access/receipts-hand-in";
import { buildPacket } from "@/data/receipts/packet";
import { receiptHandIn } from "@/data/receipts/schema";
import { sheetRows, toCsv, toXlsx } from "@/data/receipts/spreadsheet";
import { giveReceiptsTo, ownerDb, setFinance, signIn } from "./helpers";
import {
  ORIGIN,
  admin,
  staff,
  other,
  finance,
  account,
  unwrap,
  JPEG,
  form,
  receiptOf,
  tripOf,
  receiptRow,
  tripRow,
  screenOf,
  ready,
  setUpFile,
} from "./receipts-hand-in-setup";

setUpFile();

describe("who sees what", () => {
  const asked = (path: string, cookie: string) => new Request(`${ORIGIN}${path}`, { headers: { cookie } });

  it("refuses every finance read, change and file without finance access", async () => {
    const things = await ready();
    const id = unwrap(await handIn(staff, things.all)).handInId;
    const item = (await getFinanceHandIn(finance, id))!.content.trips[0]!.itemId;
    for (const actor of [staff, other, admin, null]) {
      for (const read of [() => getFinance(actor), () => getFinanceHandIn(actor, id), () => getFinanceExport(actor, { handInId: id }), () => countWaiting(actor), () => findHandedInFile(actor, things.own.fileId)]) {
        await expect(read()).rejects.toThrow();
      }
      for (const change of [() => markPaidBack(actor, id), () => undoPaidBack(actor, id), () => sendBack(actor, id, item, "no")]) {
        await expect(change()).rejects.toThrow();
      }
    }
    expect(await tripRow(things.trip)).toMatchObject({ state: "handed_in" });
    await setFinance(finance.userId, false);
    await expect(getFinance({ ...finance, financeAccess: false })).rejects.toThrow();
  });

  it("shows finance only what a hand-in holds: no drafts, nothing sent or taken back", async () => {
    const things = await ready();
    expect(await findHandedInFile(finance, things.own.fileId)).toBeNull();
    const id = unwrap(await handIn(staff, things.all)).handInId;
    expect(await findHandedInFile(finance, things.own.fileId)).not.toBeNull();
    const item = (await getFinanceHandIn(finance, id))!.content.receipts.find((r) => r.id === things.own.id)!.itemId;
    unwrap(await sendBack(finance, id, item, "Fix"));
    expect(await findHandedInFile(finance, things.own.fileId)).toBeNull();
    // Finance has acted on it, so the rest cannot be taken back.
    expect(await takeBack(staff, id)).toMatchObject({ ok: false, error: { code: "acted" } });
    expect(await getReceiptView(finance, things.card.id)).toBeNull();
  });

  it("keeps one person's things out of another's hand-in, screen and export", async () => {
    const things = await ready();
    for (const actor of [other, finance]) {
      expect(await handIn(actor, things.all)).toMatchObject({ ok: false, error: { code: "gone" } });
      expect(await setReceiptAccount(actor, things.own.id, account)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect((await screenOf(actor)).receipts).toEqual([]);
      expect((await getMyExport(actor, { receiptIds: [things.own.id], tripIds: [things.trip] }))!.groups[0]).toMatchObject({ receipts: [], trips: [] });
    }
    const id = unwrap(await handIn(staff, things.all)).handInId;
    expect(await getMyExport(other, { handInId: id })).toBeNull();
  });

  it("is refused without the module, and nothing changes", async () => {
    const things = await ready();
    await giveReceiptsTo("nobody");
    await expect(getHandInSummary(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getHandInScreen(staff)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getMyExport(staff, { all: true })).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(handIn(staff, things.all)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await tripRow(things.trip)).toMatchObject({ state: "to_hand_in" });
  });

  it("guards the download and file routes", async () => {
    const things = await ready();
    const id = unwrap(await handIn(staff, things.all)).handInId;
    const mine = (await signIn("sam@example.org"))!;
    const theirs = (await signIn("lee@example.org"))!;
    const money = (await signIn("fin@example.org"))!;
    const file = (cookie: string) => financeFile(asked(`/receipts/finance/files/${things.own.fileId}`, cookie), { params: Promise.resolve({ fileId: things.own.fileId }) });
    expect((await file(money)).status).toBe(200);
    expect((await file(mine)).status).toBe(404);
    expect((await file("")).status).toBe(404);
    for (const kind of ["pdf", "csv", "xlsx"]) {
      const own = await myExport(asked(`/receipts/export?handIn=${id}&kind=${kind}`, mine));
      expect(own.status).toBe(200);
      expect(own.headers.get("cache-control")).toBe("private, no-store");
      expect((await myExport(asked(`/receipts/export?handIn=${id}&kind=${kind}`, theirs))).status).toBe(404);
      expect((await financeExport(asked(`/receipts/finance/export?handIn=${id}&kind=${kind}`, money))).status).toBe(200);
      expect((await financeExport(asked(`/receipts/finance/export?handIn=${id}&kind=${kind}`, mine))).status).toBe(404);
    }
  });
});

describe("the PDF and the spreadsheet", () => {
  const pdfText = async (bytes: ArrayBuffer) => {
    const unpdf = await import("unpdf");
    const doc = await unpdf.getDocumentProxy(new Uint8Array(bytes.slice(0)));
    return (await unpdf.extractText(doc, { mergePages: false })).text;
  };
  const read = (stream: ReadableStream) => new Response(stream).arrayBuffer();

  it("have the same totals as the screen, with mileage rounded once, and change nothing", async () => {
    const own = await receiptOf(staff, { paidBy: "own" });
    const card = await receiptOf(staff, { vendor: "Blue Kettle Cafe", total: "18.00" });
    // Three trips of 0.105 each: 0.32 once, 0.33 line by line.
    const trips = [];
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) trips.push(await tripOf(staff, { date: d, miles: "0.15", roundTrip: false }));
    const selection = { receiptIds: [own.id, card.id], tripIds: trips };
    const summary = (await getHandInSummary(staff))!;
    expect(summary.cents).toBe(4210 + 1800 + 32);
    const data = (await getMyExport(staff, selection))!;
    const rows = sheetRows(data.groups);
    expect(rows.at(-1)).toContainEqual({ n: 60.42, dp: 2 });
    expect(rows.at(-2)).toContainEqual({ n: 0.32, dp: 2 });
    const group = data.groups[0]!;
    const bytes = await read(await buildPacket({ personName: group.person, receipts: group.receipts, trips: group.trips, summary: true, order: "date" }));
    const pages = await pdfText(bytes);
    // Summary, mileage, one page a receipt.
    expect(pages).toHaveLength(4);
    expect(pages[0]).toContain("$60.42");
    expect(pages[0]).toContain("$0.32");
    expect(pages[1]).toContain("$0.32");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4);
    expect(await receiptRow(own.id)).toMatchObject({ state: "to_hand_in" });
    expect(await ownerDb().select().from(receiptHandIn)).toEqual([]);
  });

  it("prints a photo's smaller copy when it has one, and the readable copy when it has none", async () => {
    const small = JPEG.slice(0, 40);
    const id = uuidv7();
    unwrap(await addReceiptFile(staff, { receiptId: id, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, print: small, thumbnail: JPEG }));
    unwrap(await saveReceipt(staff, id, form()));
    const older = await receiptOf(staff, { vendor: "Blue Kettle Cafe" });
    const printed = (await getMyExport(staff, { all: true }))!.groups[0]!.receipts as ExportReceipt[];
    const of = async (receiptId: string) => printed.find((r) => r.id === receiptId)!.files[0]!.load!();
    expect(await of(id)).toEqual(small);
    expect(await of(older.id)).toEqual(JPEG);
    expect(await of(older.id)).toEqual(JPEG);
  });

  it("puts a PDF receipt's own pages in, and says when a picture can't be shown", async () => {
    const source = await PDFDocument.create();
    source.addPage([300, 400]).drawText("Lantern invoice one");
    source.addPage([300, 400]).drawText("Lantern invoice two");
    source.addPage([300, 400]);
    await receiptOf(staff, {}, new Uint8Array(await source.save()));
    const group = (await getMyExport(staff, { all: true }))!.groups[0]!;
    const out = await read(await buildPacket({ personName: "Sam Staff", receipts: group.receipts, trips: [], summary: false, order: "account" }));
    // The blank page is left out.
    const own = await pdfText(out);
    expect(own).toHaveLength(2);
    expect(own[1]).toContain("Lantern invoice two");
    const bad = await read(await buildPacket({ personName: "Sam 日本 Staff", receipts: group.receipts.map((r) => ({ ...r, files: [{ kind: "image" as const, sizeBytes: 3, load: async () => new Uint8Array([1, 2, 3]) }] })), trips: [], summary: false, order: "date" }));
    expect((await pdfText(bad))[0]).toContain("can't be shown");
  });

  it("never writes a formula", async () => {
    await receiptOf(staff, { vendor: "=HYPERLINK(1)", purpose: "+1+1" });
    const groups = (await getMyExport(staff, { all: true }))!.groups;
    const csv = toCsv(groups);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("'+1+1");
    const sheet = strFromU8(unzipSync(toXlsx(groups))["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("'=HYPERLINK(1)");
    expect(sheet).not.toContain("<f>");
  });
});
