// Shared setup for the tests of adding a receipt.

// Story 21.2: adding, reading, checking and deleting one's own receipts. Every person, shop, amount and file is made up;
// the reading is a fake service, so no real AI call is made.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { type UserActor } from "@/data/access";
import { addReceiptFile, type SaveReceiptInput } from "@/data/access/receipts-add";
import { addAccount, addChartYear } from "@/data/access/receipts-setup";
import { FAKE_RECEIPT, setAiReceiptServiceForTests, type ReceiptInput } from "@/data/platform/ai-receipt-reading";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { receipt } from "@/data/receipts/schema";
import { actorFor, addUser, giveReceiptsTo, type OpenTo, ownerDb, resetDatabase, setFinance } from "./helpers";

export const ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;

export let admin: UserActor, staff: UserActor, other: UserActor, finance: UserActor;

export let files: ReturnType<typeof memoryFileStore>;

export let asked: ReceiptInput[];

export const reader = (answer = FAKE_RECEIPT, before?: () => Promise<unknown>) =>
  setAiReceiptServiceForTests({
    async readReceipt(input) {
      asked.push(input);
      await before?.();
      return { result: answer, attempts: 1 };
    },
  });

export const open = (to: OpenTo) => giveReceiptsTo(to);

/** A made-up "photo": a JPEG's first bytes and some filler. */
export const jpeg = (seed = 1, size = 64) => {
  const bytes = new Uint8Array(size).fill(seed);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
};

export async function add(actor: UserActor, over: Partial<Parameters<typeof addReceiptFile>[1]> = {}) {
  const input = { receiptId: uuidv7(), fileId: uuidv7(), append: false, last: true, original: jpeg(), readable: jpeg(2), thumbnail: jpeg(3), ...over };
  return { ...input, result: await addReceiptFile(actor, input) };
}

export const added = async (actor: UserActor = staff, over: Partial<Parameters<typeof addReceiptFile>[1]> = {}) => {
  const one = await add(actor, over);
  expect(one.result).toMatchObject({ ok: true });
  return one;
};

export const rowOf = async (id: string) => (await ownerDb().select().from(receipt).where(eq(receipt.id, id)))[0];

export async function chart(year: number, numbers: [string, string][]) {
  expect(await addChartYear(admin, { year, copyFrom: null })).toMatchObject({ ok: true });
  const ids: Record<string, string> = {};
  for (const [number, name] of numbers) {
    const made = await addAccount(admin, { year, number, name, group: "" });
    if (!made.ok) throw new Error(made.error.message);
    ids[number] = made.data.accountId;
  }
  return ids;
}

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
  splits: [],
  suggestedAccountId: null,
  ...over,
});

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    files = memoryFileStore();
    setFileStoreForTests(files);
    asked = [];
    reader();
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
    const money = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
    await setFinance(money.id, true);
    finance = actorFor({ ...money, financeAccess: true });
    await open("everyone");
  });

  afterEach(() => {
    setFileStoreForTests(null);
    setAiReceiptServiceForTests(undefined);
    vi.restoreAllMocks();
  });
}
