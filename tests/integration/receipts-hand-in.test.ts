// Story 21.4: handing in, taking back, Finance, and the PDF and spreadsheet. Every person, shop, place, amount and
// file is made up.
import { eq, sql } from "drizzle-orm";
import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as financeExport } from "@/app/(staff)/receipts/finance/export/route";
import { GET as financeFile } from "@/app/(staff)/receipts/finance/files/[fileId]/route";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { addReceiptFile, deleteReceipt, getReceiptView, listReceiptRows, saveReceipt, setReceiptPaidBy, type SaveReceiptInput } from "@/data/access/receipts-add";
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
  OWN_HAND_IN,
  sendBack,
  setReceiptAccount,
  takeBack,
  undoPaidBack,
} from "@/data/access/receipts-hand-in";
import { addTrip, changeTrip, deleteTrip, getMileage } from "@/data/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate } from "@/data/access/receipts-setup";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { buildPacket } from "@/data/receipts/packet";
import { receipt, receiptHandIn, receiptHandInItem, receiptTrip } from "@/data/receipts/schema";
import { sheetRows, toCsv, toXlsx } from "@/data/receipts/spreadsheet";
import { receiptsNeedChecking } from "@/app/(staff)/receipts/home-card";
import { actorFor, addUser, auditEvents, giveReceiptsTo, nonIdDetails, ownerDb, resetDatabase, setFinance, signIn } from "./helpers";

const ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;

let admin: UserActor, staff: UserActor, other: UserActor, finance: UserActor, finance2: UserActor;
let account: string;
let files: ReturnType<typeof memoryFileStore>;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

async function financePerson(email: string, name: string) {
  const row = await addUser({ email, name, appRole: "staff" });
  await setFinance(row.id, true);
  return actorFor({ ...row, financeAccess: true });
}

beforeEach(async () => {
  await resetDatabase();
  files = memoryFileStore();
  setFileStoreForTests(files);
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
  finance = await financePerson("fin@example.org", "Fin Money");
  finance2 = await financePerson("ivy@example.org", "Ivy Ledger");
  await giveReceiptsTo("everyone");
  unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
  account = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
  unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
});
afterEach(() => setFileStoreForTests(null));

/** A real, tiny JPEG (8 by 8, grey). */
const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

const form = (over: Partial<SaveReceiptInput> = {}): SaveReceiptInput => ({
  vendor: "Paper Lantern Supply",
  date: "2026-12-08",
  total: "42.10",
  tax: "",
  tip: "",
  paymentMethod: "",
  cardLast4: "",
  purpose: "",
  paidBy: "church_card",
  splits: [{ accountId: account, amount: "" }],
  suggestedAccountId: null,
  ...over,
});

async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}, original: Uint8Array = JPEG) {
  const id = uuidv7();
  const fileId = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId, append: false, last: true, original, readable: JPEG, thumbnail: JPEG }));
  unwrap(await saveReceipt(actor, id, form(over)));
  return { id, fileId };
}

const tripInput = { date: "2026-12-03", miles: "10.7", roundTrip: true, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner, 10 Oak Avenue", lat: 39.8, lon: -89.6 } };
const tripOf = async (actor: UserActor, over: Partial<typeof tripInput> = {}) => unwrap(await addTrip(actor, { ...tripInput, ...over })).id;

const receiptRow = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0]!;
const tripRow = async (id: string) => (await ownerDb().select().from(receiptTrip).where(eq(receiptTrip.id, id)))[0]!;
const screenOf = async (actor: UserActor) => (await getHandInScreen(actor))!;
const financeOf = async (actor: UserActor = finance) => (await getFinance(actor))!;
const tripsOf = async (actor: UserActor) => (await getMileage(actor))!.trips;

/** An own-money receipt 42.10, a card receipt 18.00 and a trip of 21.4 miles at 0.70 (14.98). */
async function ready(actor: UserActor = staff) {
  const own = await receiptOf(actor, { paidBy: "own" });
  const card = await receiptOf(actor, { vendor: "Blue Kettle Cafe", total: "18.00" });
  const trip = await tripOf(actor);
  return { own, card, trip, all: { receiptIds: [own.id, card.id], tripIds: [trip], totalCents: 7508 } };
}

describe("handing in", () => {
  it("marks a trip handed in, on its own or with receipts, with the date", async () => {
    const trip = await tripOf(staff);
    expect(unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 }))).toMatchObject({ count: 1, totalCents: 1498 });
    expect(await tripRow(trip)).toMatchObject({ state: "handed_in" });
    expect((await tripsOf(staff))[0]).toMatchObject({ state: "handed_in", handedInDay: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), rate: 7000 });

    const things = await ready();
    unwrap(await handIn(staff, things.all));
    for (const id of [things.own.id, things.card.id]) {
      expect((await getReceiptView(staff, id))!).toMatchObject({ state: "handed_in", handedInDay: expect.any(String) });
    }
    expect((await listReceiptRows(staff))!.every((r) => r.state === "handed_in" && r.handedInDay)).toBe(true);
    expect((await tripsOf(staff)).every((t) => t.state === "handed_in")).toBe(true);
    expect(await getHandInSummary(staff)).toMatchObject({ count: 0, cents: 0, owed: 1498 + 4210 + 1498 });
    expect((await screenOf(staff)).waiting).toHaveLength(2);
  });

  it("cannot be changed, deleted or handed in again, on any path", async () => {
    const things = await ready();
    unwrap(await handIn(staff, things.all));
    expect(await saveReceipt(staff, things.own.id, form({ total: "1.00" }))).toMatchObject({ ok: false });
    expect(await deleteReceipt(staff, things.own.id)).toMatchObject({ ok: false });
    expect(await setReceiptPaidBy(staff, things.own.id, "church_card")).toMatchObject({ ok: false });
    expect(await setReceiptAccount(staff, things.own.id, account)).toMatchObject({ ok: false, error: { code: "handed_in" } });
    expect(await addReceiptFile(staff, { receiptId: things.own.id, fileId: uuidv7(), append: true, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG })).toMatchObject({ ok: false });
    expect(await changeTrip(staff, things.trip, { ...tripInput, miles: "99" })).toMatchObject({ ok: false });
    expect(await deleteTrip(staff, things.trip)).toMatchObject({ ok: false });
    // The same things again are the same hand-in; with something more, nothing is handed in.
    const extra = await tripOf(staff, { date: "2026-12-04" });
    expect(await handIn(staff, { ...things.all, tripIds: [things.trip, extra], totalCents: 9006 })).toMatchObject({ ok: false, error: { code: "handed" } });
    expect(await tripRow(extra)).toMatchObject({ state: "to_hand_in" });
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
    expect(await receiptRow(things.own.id)).toMatchObject({ totalCents: 4210, paidBy: "own" });
  });

  it("is one hand-in however often and from however many phones it is pressed", async () => {
    const things = await ready();
    const both = await Promise.all([handIn(staff, things.all), handIn(staff, things.all), handIn(staff, things.all)]);
    expect(new Set(both.map((r) => unwrap(r).handInId)).size).toBe(1);
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
    expect(await ownerDb().select().from(receiptHandInItem)).toHaveLength(3);
    expect(unwrap(await handIn(staff, things.all))).toEqual(unwrap(both[0]!));
  });

  it("lets only one of two different hand-ins that share a thing through", async () => {
    const things = await ready();
    const results = await Promise.all([handIn(staff, things.all), handIn(staff, { receiptIds: [], tripIds: [things.trip], totalCents: 1498 })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
  });

  it("leaves nothing handed in when it fails halfway", async () => {
    const things = await ready();
    // The trips are written last: make that write fail.
    await ownerDb().execute(sql`CREATE FUNCTION fail_trip() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'made to fail'; END $$`);
    await ownerDb().execute(sql`CREATE TRIGGER fail_trip BEFORE UPDATE ON receipt_trip FOR EACH ROW EXECUTE FUNCTION fail_trip()`);
    try {
      await expect(handIn(staff, things.all)).rejects.toThrow();
    } finally {
      await ownerDb().execute(sql`DROP TRIGGER fail_trip ON receipt_trip`);
      await ownerDb().execute(sql`DROP FUNCTION fail_trip`);
    }
    expect(await ownerDb().select().from(receiptHandIn)).toEqual([]);
    expect(await ownerDb().select().from(receiptHandInItem)).toEqual([]);
    for (const id of [things.own.id, things.card.id]) expect(await receiptRow(id)).toMatchObject({ state: "to_hand_in", handedInAt: null });
    expect(await tripRow(things.trip)).toMatchObject({ state: "to_hand_in", handedInAt: null });
  });

  it("refuses what is not ready and a total that has changed, and hands in none of it", async () => {
    const good = await receiptOf(staff);
    const noAccount = await receiptOf(staff, { splits: [] });
    const unrated = await tripOf(staff, { date: "2025-11-01" });
    const draft = uuidv7();
    unwrap(await addReceiptFile(staff, { receiptId: draft, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
    expect(await getHandInSummary(staff)).toMatchObject({ count: 3, needs: { check: 1, account: 1, rate: 1 } });
    for (const extra of [{ receiptIds: [noAccount.id] }, { receiptIds: [draft] }, { tripIds: [unrated] }]) {
      expect(await handIn(staff, { receiptIds: [good.id, ...(extra.receiptIds ?? [])], tripIds: extra.tripIds ?? [], totalCents: 4210 })).toMatchObject({ ok: false, error: { code: "not_ready" } });
    }
    expect(await handIn(staff, { receiptIds: [good.id], tripIds: [], totalCents: 1 })).toMatchObject({ ok: false, error: { code: "changed" } });
    expect(await handIn(staff, { receiptIds: [], tripIds: [], totalCents: 0 })).toMatchObject({ ok: false });
    expect(await receiptRow(good.id)).toMatchObject({ state: "to_hand_in" });
    unwrap(await setReceiptAccount(staff, noAccount.id, account));
    unwrap(await handIn(staff, { receiptIds: [good.id, noAccount.id], tripIds: [], totalCents: 8420 }));
  });

  it("keeps the rate it was handed in at after the rate changes", async () => {
    const trip = await tripOf(staff);
    unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 }));
    await ownerDb().execute(sql`UPDATE receipt_mileage_rate SET rate_ten_thousandths = 9000`);
    expect((await tripsOf(staff))[0]).toMatchObject({ rate: 7000 });
    expect((await screenOf(staff)).waiting[0]!.content.trips[0]).toMatchObject({ rate: 7000 });
    expect((await getHandInSummary(staff))!.owed).toBe(1498);
  });
});

describe("taking back, paying back and sending back", () => {
  async function handedIn(actor: UserActor = staff) {
    const things = await ready(actor);
    return { ...things, id: unwrap(await handIn(actor, things.all)).handInId };
  }

  it("takes a whole hand-in back until finance has acted", async () => {
    const h = await handedIn();
    expect(await takeBack(other, h.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    unwrap(await takeBack(staff, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in", handedInAt: null });
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "to_hand_in" });
    expect((await financeOf()).waiting).toEqual([]);
    const again = unwrap(await handIn(staff, h.all)).handInId;
    expect(again).not.toBe(h.id);
    unwrap(await markPaidBack(finance, again));
    expect(await takeBack(staff, again)).toMatchObject({ ok: false, error: { code: "acted" } });
  });

  it("marks own money and mileage paid back, records who and when, and can be undone", async () => {
    const h = await handedIn();
    expect((await financeOf()).waiting.map((w) => w.id)).toEqual([h.id]);
    expect(await countWaiting(finance)).toBe(1);
    unwrap(await markPaidBack(finance, h.id));
    unwrap(await markPaidBack(finance, h.id));
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "paid_back" });
    expect(await tripRow(h.trip)).toMatchObject({ state: "paid_back" });
    expect(await receiptRow(h.card.id)).toMatchObject({ state: "done" });
    expect((await financeOf()).finished[0]).toMatchObject({ id: h.id, finishedByName: "Fin Money", finishedAt: expect.any(Date) });
    expect((await getHandInSummary(staff))!.owed).toBe(0);
    // The search by person and year, the same for the list and the spreadsheet.
    const year = (await financeOf()).years[0]!;
    for (const [search, count] of [[{ person: staff.userId, year }, 1], [{ person: other.userId }, 0], [{ year: "1999" }, 0]] as const) {
      expect((await getFinance(finance, search))!.finished).toHaveLength(count);
      expect((await getFinanceExport(finance, { state: "finished", ...search }))!.groups).toHaveLength(count);
    }
    unwrap(await undoPaidBack(finance, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "handed_in", finishedAt: null });
    expect((await financeOf()).finished).toEqual([]);
    expect((await financeOf()).waiting).toHaveLength(1);
  });

  it("sends one thing back with a note; the rest stays and can be paid", async () => {
    const h = await handedIn();
    const detail = (await getFinanceHandIn(finance, h.id))!;
    const item = detail.content.trips[0]!.itemId;
    expect(await sendBack(finance, h.id, item, "  ")).toMatchObject({ ok: false });
    expect(await sendBack(finance, h.id, uuidv7(), "No")).toMatchObject({ ok: false });
    unwrap(await sendBack(finance, h.id, item, "Which hospital?"));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in" });
    expect((await tripsOf(staff))[0]).toMatchObject({ sentBackNote: "Which hospital?" });
    expect((await getHandInSummary(staff))!.sentBack).toEqual([{ id: h.trip, kind: "trip", note: "Which hospital?" }]);
    // So Home does not say that nothing needs them (story 19.26).
    expect(await receiptsNeedChecking(Promise.resolve([await getHandInSummary(staff), null, null]))).toBe(true);
    expect((await getFinanceHandIn(finance, h.id))!.content.trips).toEqual([]);
    unwrap(await markPaidBack(finance, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in" });
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "paid_back" });
    expect(await sendBack(finance, h.id, detail.content.receipts[0]!.itemId, "Late")).toMatchObject({ ok: false, error: { code: "finished" } });
    // Only the one sent back is there to hand in again, and the note goes once it is.
    unwrap(await handIn(staff, { receiptIds: [], tripIds: [h.trip], totalCents: 1498 }));
    expect((await tripsOf(staff))[0]).toMatchObject({ sentBackNote: null });
  });

  it("drops a hand-in from finance once everything in it was sent back", async () => {
    const trip = await tripOf(staff);
    const id = unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 })).handInId;
    unwrap(await sendBack(finance, id, (await getFinanceHandIn(finance, id))!.content.trips[0]!.itemId, "Fix"));
    expect((await financeOf()).waiting).toEqual([]);
    expect(await markPaidBack(finance, id)).toMatchObject({ ok: false });
  });

  it("lets nobody finish their own, unless nobody else has finance access, and records that", async () => {
    const h = await handedIn(finance);
    expect((await financeOf()).waiting[0]).toMatchObject({ mine: true });
    expect((await financeOf()).alone).toBe(false);
    expect(await markPaidBack(finance, h.id)).toMatchObject({ ok: false, error: { message: OWN_HAND_IN } });
    expect(await sendBack(finance, h.id, (await getFinanceHandIn(finance, h.id))!.content.trips[0]!.itemId, "x")).toMatchObject({ ok: false, error: { code: "own" } });
    unwrap(await markPaidBack(finance2, h.id));
    expect(await undoPaidBack(finance, h.id)).toMatchObject({ ok: false, error: { code: "own" } });
    unwrap(await undoPaidBack(finance2, h.id));
    await setFinance(finance2.userId, false);
    expect((await financeOf()).alone).toBe(true);
    unwrap(await markPaidBack(finance, h.id));
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "receipt_hand_in.paid_back").map((e) => e.details)).toEqual([{ own: false }, { own: true }]);
  });

  it("keeps only ids, counts and reasons in the record of what happened", async () => {
    const h = await handedIn();
    unwrap(await sendBack(finance, h.id, (await getFinanceHandIn(finance, h.id))!.content.trips[0]!.itemId, "Secret words"));
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt_hand_in"));
    expect(events.length).toBeGreaterThan(1);
    expect(JSON.stringify(events)).not.toContain("Secret words");
    for (const e of events) expect(nonIdDetails((e.details ?? {}) as Record<string, unknown>, new Set(["not_ready", "changed"]))).toEqual([]);
  });
});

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
