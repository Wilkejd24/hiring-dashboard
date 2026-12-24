// Story 21.12, part A: what the old app did and the portal did not yet. Correcting what was handed in, saving with
// nothing filled in, saved filters, downloading a list, reading again, Home's latest and Spending's dates. Every person,
// shop, amount and file is made up; the reading is a fake service.
import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import type { UserActor } from "@/src/access";
import {
  addReceiptFile,
  deleteFilter,
  deleteReceipt,
  getReceiptView,
  listReceiptRows,
  listSavedFilters,
  putBackReceipt,
  readReceiptAgain,
  saveFilter,
  saveReceipt,
  setReceiptPaidBy,
  type SaveReceiptInput,
} from "@/src/access/receipts-add";
import { getHandInSummary, handIn, markPaidBack } from "@/src/access/receipts-hand-in";
import { addTrip, changeTrip, deleteTrip, getMileage, putBackTrip } from "@/src/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate, setReceiptsOpenTo } from "@/src/access/receipts-setup";
import { getSpending } from "@/src/access/receipts-spending";
import { setFinanceAccess } from "@/src/access/users";
import { FAKE_RECEIPT, setAiReceiptServiceForTests } from "@/src/platform/ai";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { NO_FILTERS, SAVED_FILTERS_MAX, matchesFilters } from "@/src/receipts/list-filters";
import { receipt, receiptHandIn, receiptHandInItem, receiptPerson, receiptTrip } from "@/src/receipts/schema";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn, textOf } from "./helpers";

const ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;
const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

let admin: UserActor, staff: UserActor, other: UserActor;
let account: string;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

beforeEach(async () => {
  await resetDatabase();
  setFileStoreForTests(memoryFileStore());
  setAiReceiptServiceForTests({ readReceipt: async () => ({ result: FAKE_RECEIPT, attempts: 1 }) });
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
  unwrap(await setReceiptsOpenTo(admin, "everyone"));
  unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
  account = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
  unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
});
afterEach(() => {
  setFileStoreForTests(null);
  setAiReceiptServiceForTests(null);
});

/** Turns Finance on by giving one person the access. */
async function financeOn() {
  const row = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
  await setFinanceAccess(admin, row.id, true);
  return actorFor({ ...row, financeAccess: true });
}

const form = (over: Partial<SaveReceiptInput> = {}): SaveReceiptInput => ({
  vendor: "Paper Lantern Supply",
  date: "2026-12-08",
  total: "42.10",
  tax: "",
  tip: "",
  paymentMethod: "",
  cardLast4: "",
  purpose: "",
  paidBy: "own",
  splits: [{ accountId: account, amount: "" }],
  suggestedAccountId: null,
  ...over,
});

async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}) {
  const id = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  unwrap(await saveReceipt(actor, id, form(over)));
  return id;
}
const tripInput = { date: "2026-12-03", miles: "10", roundTrip: false, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner", lat: 39.8, lon: -89.6 } };
const tripOf = async () => unwrap(await addTrip(staff, tripInput)).id;

const rowOf = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0];
const tripRow = async (id: string) => (await ownerDb().select().from(receiptTrip).where(eq(receiptTrip.id, id)))[0];
const handIns = () => ownerDb().select().from(receiptHandIn);
const held = async () => (await ownerDb().select().from(receiptHandInItem)).filter((i) => !i.releasedAt);

/** Two receipts (own 42.10, card 18.00) and a trip (7.00), handed in together. */
async function handedIn() {
  const own = await receiptOf(staff);
  const card = await receiptOf(staff, { vendor: "Blue Kettle Cafe", total: "18.00", paidBy: "church_card" });
  const trip = await tripOf();
  const { handInId } = unwrap(await handIn(staff, { receiptIds: [own, card], tripIds: [trip], totalCents: 4210 + 1800 + 700, asBefore: true }));
  return { own, card, trip, handInId };
}

describe("saving, as the old app", () => {
  it("needs nothing, and a list without a date or total still reads", async () => {
    const id = await receiptOf(staff, { vendor: "", date: "", total: "", splits: [] });
    expect(await rowOf(id)).toMatchObject({ draft: false, vendor: "", date: null, totalCents: null });
    expect(await handIn(staff, { receiptIds: [id], tripIds: [], totalCents: 0, asBefore: true })).toMatchObject({ ok: false });
  });
});

describe("correcting what was handed in, with Finance not in use", () => {
  it("saves a correction in place, and keeps the date and total it needs", async () => {
    const things = await handedIn();
    expect(await saveReceipt(staff, things.own, form({ date: "", total: "" }))).toMatchObject({ ok: false, error: { fields: { date: expect.any(String), total: expect.any(String) } } });
    unwrap(await saveReceipt(staff, things.own, form({ vendor: "Corner Shop", total: "43.00" })));
    expect(await rowOf(things.own)).toMatchObject({ state: "handed_in", vendor: "Corner Shop", totalCents: 4300 });
    expect((await getHandInSummary(staff))!.owed).toBe(4300 + 700);
    const event = (await auditEvents()).find((e) => e.action === "receipt.corrected")!;
    expect(event.details).toEqual({ handInId: things.handInId });
  });

  it("puts one back, deletes one, and closes the hand-in when the last has gone", async () => {
    const things = await handedIn();
    unwrap(await putBackReceipt(staff, things.own));
    expect(await rowOf(things.own)).toMatchObject({ state: "to_hand_in", handedInAt: null });
    expect((await held()).map((i) => i.receiptId ?? i.tripId).sort()).toEqual([things.card, things.trip].sort());
    unwrap(await deleteReceipt(staff, things.card));
    expect(await rowOf(things.card)).toBeUndefined();
    expect((await handIns())[0]).toMatchObject({ state: "open" });
    unwrap(await deleteTrip(staff, things.trip));
    expect(await tripRow(things.trip)).toBeUndefined();
    expect((await handIns())[0]).toMatchObject({ state: "taken_back" });
    // What was put back can be handed in again.
    unwrap(await handIn(staff, { receiptIds: [things.own], tripIds: [], totalCents: 4210, asBefore: true }));
  });

  it("answers two presses, or a press and a delete, without leaving anything half in", async () => {
    const things = await handedIn();
    const twice = await Promise.all([putBackReceipt(staff, things.own), putBackReceipt(staff, things.own)]);
    expect(twice.every((r) => r.ok)).toBe(true);
    await Promise.all([putBackReceipt(staff, things.card), deleteReceipt(staff, things.card), putBackTrip(staff, things.trip)]);
    expect(await held()).toEqual([]);
    expect((await handIns())[0]).toMatchObject({ state: "taken_back" });
    expect(await rowOf(things.own)).toMatchObject({ state: "to_hand_in" });
  });

  it("corrects a finished one too, keeping finished apart for own money and the church card", async () => {
    const things = await handedIn();
    const finance = await financeOn();
    unwrap(await markPaidBack(finance, things.handInId));
    await setFinanceAccess(admin, finance.userId, false);
    unwrap(await setReceiptPaidBy(staff, things.own, "church_card"));
    expect(await rowOf(things.own)).toMatchObject({ state: "done", paidBy: "church_card" });
    unwrap(await putBackReceipt(staff, things.own));
    expect(await rowOf(things.own)).toMatchObject({ state: "to_hand_in" });
    expect((await handIns())[0]).toMatchObject({ state: "finished" });
  });

  it("moves a corrected trip to the new date's rate, and refuses a date with none", async () => {
    unwrap(await saveMileageRate(admin, null, { rate: "0.50", from: "2025-01-01", to: "2025-12-31" }));
    const things = await handedIn();
    unwrap(await changeTrip(staff, things.trip, { ...tripInput, date: "2025-06-01" }));
    expect((await getMileage(staff))!.trips[0]).toMatchObject({ state: "handed_in", rate: 5000 });
    expect(await changeTrip(staff, things.trip, { ...tripInput, date: "2024-06-01" })).toMatchObject({ ok: false, error: { fields: { date: expect.any(String) } } });
    unwrap(await putBackTrip(staff, things.trip));
    expect(await tripRow(things.trip)).toMatchObject({ state: "to_hand_in", date: "2025-06-01" });
  });

  it("is one's own only", async () => {
    const things = await handedIn();
    for (const result of [await putBackReceipt(other, things.own), await deleteReceipt(other, things.own), await saveReceipt(other, things.own, form()), await deleteTrip(other, things.trip), await putBackTrip(other, things.trip)]) {
      expect(result).toMatchObject({ ok: false });
    }
    expect(await held()).toHaveLength(3);
  });
});

it("with Finance in use, what was handed in stays as it is", async () => {
  const things = await handedIn();
  await financeOn();
  const results = [
    await putBackReceipt(staff, things.own),
    await deleteReceipt(staff, things.own),
    await saveReceipt(staff, things.own, form({ total: "1.00" })),
    await setReceiptPaidBy(staff, things.own, "church_card"),
    await changeTrip(staff, things.trip, tripInput),
    await deleteTrip(staff, things.trip),
    await putBackTrip(staff, things.trip),
  ];
  for (const result of results) expect(result).toMatchObject({ ok: false });
  expect(await held()).toHaveLength(3);
  expect(await rowOf(things.own)).toMatchObject({ totalCents: 4210, paidBy: "own", state: "handed_in" });
});

describe("saved filters", () => {
  const office = { name: "Office", filters: { ...NO_FILTERS, account: "5120", status: "any" as const } };

  it("keeps them by name, leaves out what no longer fits, and logs no name", async () => {
    unwrap(await saveFilter(staff, office));
    unwrap(await saveFilter(staff, { ...office, filters: { ...office.filters, min: "5" } }));
    expect(await listSavedFilters(staff)).toEqual([{ name: "Office", filters: { ...office.filters, min: "5" } }]);
    expect(await listSavedFilters(other)).toEqual([]);
    await ownerDb().execute(sql`update receipt_person set saved_filters = saved_filters || '[{"name":"Old","filters":{"year":"2024"}}, 7]'::jsonb`);
    expect(await listSavedFilters(staff)).toHaveLength(1);
    await ownerDb().update(receiptPerson).set({ savedFilters: { not: "a list" } });
    expect(await listSavedFilters(staff)).toEqual([]);
    expect(textOf((await auditEvents()).map((e) => e.details))).not.toContain("Office");
    unwrap(await saveFilter(staff, office));
    expect(unwrap(await deleteFilter(staff, "Office")).saved).toEqual([]);
  });

  it("has a limit on the name and on how many", async () => {
    expect(await saveFilter(staff, { ...office, name: "x".repeat(81) })).toMatchObject({ ok: false });
    for (let i = 0; i < SAVED_FILTERS_MAX; i++) unwrap(await saveFilter(staff, { ...office, name: `Filter ${i}` }));
    expect(await saveFilter(staff, office)).toMatchObject({ ok: false });
    unwrap(await saveFilter(staff, { ...office, name: "Filter 1" }));
  });

  it("narrows by dates, vendor and amount", () => {
    const row = { vendor: "Blue Kettle Cafe", date: "2026-12-08", totalCents: 1800, paidBy: "own", accounts: [{ number: "5120" }] };
    expect(matchesFilters(row, { ...NO_FILTERS, from: "2026-12-01", to: "2026-12-08", vendor: "kettle", min: "18", max: "18.00" })).toBe(true);
    expect(matchesFilters(row, { ...NO_FILTERS, max: "17.99" })).toBe(false);
    expect(matchesFilters({ ...row, date: null }, { ...NO_FILTERS, from: "2026-01-01" })).toBe(false);
  });
});

it("downloads a filtered list, handed in or not, one's own only and no drafts", async () => {
  const things = await handedIn();
  const open = await receiptOf(staff, { vendor: "Open One", total: "" });
  const theirs = await receiptOf(other, { vendor: "Not Mine" });
  const headers = { cookie: (await signIn("sam@example.org"))! };
  const get = (kind: string) => myExport(new Request(`${ORIGIN}/receipts/export?list=${[things.own, things.card, open, theirs].join(",")}&kind=${kind}`, { headers }));
  const csv = await (await get("csv")).text();
  expect(csv).toContain("Paper Lantern Supply");
  expect(csv).toContain("Handed in");
  expect(csv).toContain("Open One");
  expect(csv).toContain("To hand in");
  expect(csv).not.toContain("Not Mine");
  const pdf = await get("pdf");
  expect(pdf.status).toBe(200);
  expect((await pdf.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  expect(await rowOf(open)).toMatchObject({ state: "to_hand_in" });
});

it("reads a saved receipt again for the form, without writing its fields", async () => {
  const id = await receiptOf(staff, { vendor: "Typed by me", total: "1.00" });
  const read = unwrap(await readReceiptAgain(staff, id));
  expect(read).toMatchObject({ state: "ok", fields: { vendor: FAKE_RECEIPT.vendor } });
  expect(await rowOf(id)).toMatchObject({ vendor: "Typed by me", totalCents: 100 });
  expect((await getReceiptView(staff, id))!.canRead).toBe(true);
  expect(await readReceiptAgain(other, id)).toMatchObject({ ok: false });
  unwrap(await handIn(staff, { receiptIds: [id], tripIds: [], totalCents: 100, asBefore: true }));
  expect(await readReceiptAgain(staff, id)).toMatchObject({ ok: false });
});

it("gives Home what needs checking and the latest, only when asked", async () => {
  for (const [vendor, date] of [["A", "2026-12-01"], ["B", "2026-12-02"], ["C", "2026-12-03"], ["D", "2026-12-04"]] as const) await receiptOf(staff, { vendor, date });
  unwrap(await addReceiptFile(staff, { receiptId: uuidv7(), fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  const summary = (await getHandInSummary(staff, { glance: true }))!;
  expect(summary.latest.map((r) => r.vendor)).toEqual(["D", "C", "B"]);
  expect(summary.check).toHaveLength(1);
  expect(await getHandInSummary(staff)).toMatchObject({ latest: [], check: [], count: 4 });
});

it("shows spending for all time and between one's own dates", async () => {
  await receiptOf(staff, { date: "2024-03-01", total: "5.00" });
  await receiptOf(staff, { date: "2026-12-08", total: "7.00" });
  const total = async (period: "all" | "custom", from = "", to = "") => (await getSpending(staff, { period, dates: { from, to } }))!.totalCents;
  expect(await total("all")).toBe(1200);
  expect(await total("custom")).toBe(1200);
  expect(await total("custom", "2025-01-01")).toBe(700);
  expect(await total("custom", "", "2024-03-01")).toBe(500);
  expect(await total("custom", "2026-13-40", "nonsense")).toBe(1200);
});
