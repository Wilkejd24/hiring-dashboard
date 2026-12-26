// Shared setup for the receipt report tests.

// Story 21.11: handing in as the old app did, while Finance is not in use: Create PDF, Email it, and the mileage report.
// The email service is a stand-in that keeps to Resend's rules for a key. Every person, shop, place and amount is made up.

import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach } from "vitest";
import type { UserActor } from "@/data/access";
import { addReceiptFile, saveReceipt, type SaveReceiptInput } from "@/data/access/receipts-add";
import { addTrip } from "@/data/access/receipts-mileage";
import { addAccount, addChartYear, saveMileageRate, setChurchReportEmails } from "@/data/access/receipts-setup";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { receipt, receiptHandIn, receiptTrip } from "@/data/receipts/schema";
import { actorFor, addUser, auditEvents, giveReceiptsTo, ownerDb, resetDatabase, signIn } from "./helpers";

export type Payload = { to: string[]; cc?: string[]; reply_to: string; subject: string; text: string; html: string; attachments: { filename: string; content: string; content_type: string }[] };

export type Answer = { data: { id: string } | null; error: { name: string; message: string; statusCode: number | null } | null };

/** The mail service each test file mocks, handed to setUpFile. */
let service: { sent: unknown[]; keys: Map<string, string>; onTaken: (() => Promise<void>) | null; next: unknown[] };

export const sent = () => service.sent as Payload[];

export const OFFICE = "office@example.org";

export let admin: UserActor, sam: UserActor, lee: UserActor;

export let finId: string;

export let account: string;

export let files: ReturnType<typeof memoryFileStore>;

export type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

/** Sign-in links go to the captured emails, not to the stand-in. */
export async function login(email: string) {
  process.env.EMAIL_TRANSPORT = "capture";
  try {
    return await signIn(email);
  } finally {
    delete process.env.EMAIL_TRANSPORT;
  }
}

export const refusal = (result: Result<unknown>) => (result.ok ? "ok" : result.error.message);

export const env = { EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT, RESEND_API_KEY: process.env.RESEND_API_KEY };

export const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

export async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}) {
  const id = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  unwrap(await saveReceipt(actor, id, { vendor: "Paper Lantern Supply", date: "2026-12-08", total: "42.10", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "church_card", splits: [{ accountId: account, amount: "" }], suggestedAccountId: null, ...over }));
  return id;
}

export const tripInput = { date: "2026-12-03", miles: "10.7", roundTrip: true, purpose: "Hospital visit", from: { label: "Church", lat: null, lon: null }, to: { label: "Maple Diner, 10 Oak Avenue", lat: null, lon: null } };

export const tripOf = async (actor: UserActor, over: Partial<typeof tripInput> = {}) => unwrap(await addTrip(actor, { ...tripInput, ...over })).id;

/** Two of Sam's receipts, 42.10 and 18.00, the second with no account. */
export async function two() {
  const ids = [await receiptOf(sam), await receiptOf(sam, { vendor: "Maple Diner", date: "2026-12-01", total: "18.00", paidBy: "own", splits: [] })];
  return { ids, press: { key: uuidv7(), receiptIds: ids, totalCents: 6010, summary: true, order: "date" as const, mark: true } };
}

export const states = async (ids: string[]) => Promise.all(ids.map(async (id) => (await ownerDb().select({ s: receipt.state }).from(receipt).where(eq(receipt.id, id)))[0]?.s));

export const tripState = async (id: string) => (await ownerDb().select({ s: receiptTrip.state }).from(receiptTrip).where(eq(receiptTrip.id, id)))[0]!.s;

export const handIns = () => ownerDb().select().from(receiptHandIn);

export const pagesOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

export const attached = (n = 0) => new Uint8Array(Buffer.from(sent()[n]!.attachments[0]!.content, "base64"));

export const reasons = async () => (await auditEvents()).filter((e) => e.action === "receipt_report.email_failed").map((e) => (e.details as { reason: string }).reason);

export const DECEMBER_RANGE = { from: "2026-12-01", to: "2026-12-31" };

export function setUpFile(mail: typeof service) {
  service = mail;
  beforeEach(async () => {
    delete process.env.EMAIL_TRANSPORT;
    process.env.RESEND_API_KEY = "re_test_dummy";
    Object.assign(service, { sent: [], keys: new Map(), onTaken: null, next: [] });
    await resetDatabase();
    files = memoryFileStore();
    setFileStoreForTests(files);
    await giveReceiptsTo("everyone");
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    lee = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
    finId = (await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" })).id;
    unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
    account = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
    unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
    unwrap(await setChurchReportEmails(admin, OFFICE));
  });

  afterEach(() => {
    setFileStoreForTests(null);
    for (const [key, value] of Object.entries(env)) if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
}
