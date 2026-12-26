// Shared setup for the tests of someone leaving.

// Story 19.9: what someone who has been deactivated leaves behind. Every person, shop, place, amount and file is
// made up.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach } from "vitest";
import { GET as financeFile } from "@/app/(staff)/receipts/finance/files/[fileId]/route";
import { type UserActor } from "@/data/access";
import { getLeftReceipts } from "@/data/access/leaving";
import { addReceiptFile, saveReceipt, type SaveReceiptInput } from "@/data/access/receipts-add";
import { addTrip } from "@/data/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate } from "@/data/access/receipts-setup";
import { setUserActive } from "@/data/access/users";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { receipt } from "@/data/receipts/schema";
import { actorFor, addUser, giveReceiptsTo, ownerDb, resetDatabase, setFinance, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

export let admin: UserActor, bookkeeper: UserActor, finance2: UserActor, manager: UserActor, sam: UserActor;

export let account: string;

export const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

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
  paidBy: "own",
  splits: [{ accountId: account, amount: "" }],
  suggestedAccountId: null,
  ...over,
});

/** A receipt of theirs: checked, or, with `saved` false, only its photo. */
export async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}, saved = true) {
  const id = uuidv7();
  const fileId = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId, append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  if (saved) unwrap(await saveReceipt(actor, id, form(over)));
  return { id, fileId };
}

export const tripOf = async (actor: UserActor, date = "2026-12-03") =>
  unwrap(await addTrip(actor, { date, miles: "10", roundTrip: false, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner", lat: 39.8, lon: -89.6 } })).id;

export const deactivate = async () => unwrap(await setUserActive(admin, sam.userId, false));

export const reactivate = async () => unwrap(await setUserActive(admin, sam.userId, true));

export const receiptRow = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0]!;

export const leftOf = async (actor: UserActor = bookkeeper) => (await getLeftReceipts(actor, sam.userId))!;

export const seen = async (actor: UserActor = admin) => {
  const { count, totalCents } = (await leftOf(actor)).ready;
  return { count, totalCents };
};

export const fileResponse = async (email: string, fileId: string) =>
  financeFile(new Request(`${TEST_BASE_URL}/receipts/finance/files/${fileId}`, { headers: { cookie: await signIn(email) } }), { params: Promise.resolve({ fileId }) });

export async function person(email: string, name: string, appRole: "staff" | "admin" | "hiring_manager", financeAccess = false) {
  const row = await addUser({ email, name, appRole });
  if (financeAccess) await setFinance(row.id, true);
  return actorFor({ ...row, financeAccess });
}

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    setFileStoreForTests(memoryFileStore());
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    bookkeeper = await person("fin@example.org", "Fin Money", "staff", true);
    finance2 = await person("ivy@example.org", "Ivy Ledger", "staff", true);
    manager = await person("hal@example.org", "Hal Manager", "hiring_manager");
    sam = await person("sam@example.org", "Sam Staff", "staff");
    await giveReceiptsTo("everyone");
    unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
    account = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
    unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
  });

  afterEach(() => setFileStoreForTests(null));
}
