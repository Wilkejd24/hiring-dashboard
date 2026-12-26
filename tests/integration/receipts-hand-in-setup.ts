// Shared setup for the hand-in tests.

// Story 21.4: handing in, taking back, Finance, and the PDF and spreadsheet. Every person, shop, place, amount and
// file is made up.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach } from "vitest";
import { type UserActor } from "@/data/access";
import { addReceiptFile, saveReceipt, type SaveReceiptInput } from "@/data/access/receipts-add";
import { getFinance, getHandInScreen } from "@/data/access/receipts-hand-in";
import { addTrip, getMileage } from "@/data/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate } from "@/data/access/receipts-setup";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { receipt, receiptTrip } from "@/data/receipts/schema";
import { actorFor, addUser, giveReceiptsTo, ownerDb, resetDatabase, setFinance } from "./helpers";

export const ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;

export let admin: UserActor, staff: UserActor, other: UserActor, finance: UserActor, finance2: UserActor;

export let account: string;

export let files: ReturnType<typeof memoryFileStore>;

export const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

export async function financePerson(email: string, name: string) {
  const row = await addUser({ email, name, appRole: "staff" });
  await setFinance(row.id, true);
  return actorFor({ ...row, financeAccess: true });
}

/** A real, tiny JPEG (8 by 8, grey). */
export const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

export const form = (over: Partial<SaveReceiptInput> = {}): SaveReceiptInput => ({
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

export async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}, original: Uint8Array = JPEG) {
  const id = uuidv7();
  const fileId = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId, append: false, last: true, original, readable: JPEG, thumbnail: JPEG }));
  unwrap(await saveReceipt(actor, id, form(over)));
  return { id, fileId };
}

export const tripInput = { date: "2026-12-03", miles: "10.7", roundTrip: true, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner, 10 Oak Avenue", lat: 39.8, lon: -89.6 } };

export const tripOf = async (actor: UserActor, over: Partial<typeof tripInput> = {}) => unwrap(await addTrip(actor, { ...tripInput, ...over })).id;

export const receiptRow = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0]!;

export const tripRow = async (id: string) => (await ownerDb().select().from(receiptTrip).where(eq(receiptTrip.id, id)))[0]!;

export const screenOf = async (actor: UserActor) => (await getHandInScreen(actor))!;

export const financeOf = async (actor: UserActor = finance) => (await getFinance(actor))!;

export const tripsOf = async (actor: UserActor) => (await getMileage(actor))!.trips;

/** An own-money receipt 42.10, a card receipt 18.00 and a trip of 21.4 miles at 0.70 (14.98). */
export async function ready(actor: UserActor = staff) {
  const own = await receiptOf(actor, { paidBy: "own" });
  const card = await receiptOf(actor, { vendor: "Blue Kettle Cafe", total: "18.00" });
  const trip = await tripOf(actor);
  return { own, card, trip, all: { receiptIds: [own.id, card.id], tripIds: [trip], totalCents: 7508 } };
}

export function setUpFile() {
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
}
