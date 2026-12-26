// Story 21.11: handing in as the old app did, while Finance is not in use: Create PDF, Email it, and the mileage report.
// The email service is a stand-in that keeps to Resend's rules for a key. Every person, shop, place and amount is made up.
import { eq, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import { GET as mileageReport } from "@/app/(staff)/receipts/mileage/report/route";
import type { UserActor } from "@/data/access";
import { addReceiptFile, deleteReceipt, saveReceipt, type SaveReceiptInput } from "@/data/access/receipts-add";
import { getHandInScreen, getHandInSummary, handIn, takeBack } from "@/data/access/receipts-hand-in";
import { addTrip, deleteTrip, getMileage } from "@/data/access/receipts-mileage";
import { EMAIL_PDF_BYTES, EMAIL_WORDS, emailMileage, emailReceipts, getMileageHandIns, getMileageReport, getReportEmails, handInMileage, setMyReportEmails } from "@/data/access/receipts-report";
import { addAccount, addChartYear, getChurchReportEmails, saveMileageRate, setChurchReportEmails } from "@/data/access/receipts-setup";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { summarizeTrips } from "@/data/receipts/mileage";
import { MILEAGE_COLUMNS, mileagePdf, mileageRows } from "@/data/receipts/mileage-report";
import { base64Within } from "@/data/receipts/packet";
import { inRange, periodHolding, periodLabel } from "@/data/receipts/periods";
import { parseReportEmails, sendsTo } from "@/data/receipts/report-emails";
import { receipt, receiptFile, receiptHandIn, receiptTrip } from "@/data/receipts/schema";
import { REPORT_EMAILS_PER_HOUR } from "@/data/receipts/search-limit";
import { actorFor, addUser, auditEvents, giveReceiptsTo, nonIdDetails, ownerDb, resetDatabase, setFinance, signIn } from "./helpers";

/** Runs once between a press's two reads: whether it was made before, and what there is to send. */
const between = vi.hoisted(() => ({ run: null as (() => Promise<unknown>) | null }));
vi.mock("@/data/receipts/hand-in", async (original) => {
  const real = await original<typeof import("@/data/receipts/hand-in")>();
  const toHandIn: typeof real.toHandIn = async (...args) => {
    const run = between.run;
    between.run = null;
    await run?.();
    return real.toHandIn(...args);
  };
  return { ...real, toHandIn };
});

type Payload = { to: string[]; cc?: string[]; reply_to: string; subject: string; text: string; html: string; attachments: { filename: string; content: string; content_type: string }[] };
type Answer = { data: { id: string } | null; error: { name: string; message: string; statusCode: number | null } | null };

/** As Resend: the same key with the same message answers again without sending; with another message it is refused. */
const service = vi.hoisted(() => ({
  sent: [] as unknown[],
  keys: new Map<string, string>(),
  /** Runs once, when the email has been taken. */
  onTaken: null as (() => Promise<void>) | null,
  /** The next answers instead of the usual. "lost" takes the email and never answers. */
  next: [] as (Answer | "lost")[],
}));
vi.mock("resend", () => ({
  Resend: class {
    async post(path: string, _entity: unknown, options: { idempotencyKey: string; body: Uint8Array }): Promise<Answer> {
      if (path !== "/emails") throw new Error(path);
      const next = service.next.shift();
      if (next && next !== "lost") return next;
      const body = new TextDecoder("utf-8", { fatal: true }).decode(options.body);
      const before = service.keys.get(options.idempotencyKey);
      if (before !== undefined && before !== body) return { data: null, error: { name: "invalid_idempotent_request", message: "used", statusCode: 409 } };
      if (before === undefined) {
        service.keys.set(options.idempotencyKey, body);
        service.sent.push(JSON.parse(body));
      }
      const run = service.onTaken;
      service.onTaken = null;
      await run?.();
      return next === "lost" ? { data: null, error: { name: "application_error", message: "timed out", statusCode: null } } : { data: { id: "re_1" }, error: null };
    }
  },
}));
const sent = () => service.sent as Payload[];

const OFFICE = "office@example.org";
let admin: UserActor, sam: UserActor, lee: UserActor;
let finId: string;
let account: string;
let files: ReturnType<typeof memoryFileStore>;

type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};
/** Sign-in links go to the captured emails, not to the stand-in. */
async function login(email: string) {
  process.env.EMAIL_TRANSPORT = "capture";
  try {
    return await signIn(email);
  } finally {
    delete process.env.EMAIL_TRANSPORT;
  }
}
const refusal = (result: Result<unknown>) => (result.ok ? "ok" : result.error.message);

const env = { EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT, RESEND_API_KEY: process.env.RESEND_API_KEY };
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

const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);

async function receiptOf(actor: UserActor, over: Partial<SaveReceiptInput> = {}) {
  const id = uuidv7();
  unwrap(await addReceiptFile(actor, { receiptId: id, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
  unwrap(await saveReceipt(actor, id, { vendor: "Paper Lantern Supply", date: "2026-12-08", total: "42.10", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "church_card", splits: [{ accountId: account, amount: "" }], suggestedAccountId: null, ...over }));
  return id;
}
const tripInput = { date: "2026-12-03", miles: "10.7", roundTrip: true, purpose: "Hospital visit", from: { label: "Church", lat: null, lon: null }, to: { label: "Maple Diner, 10 Oak Avenue", lat: null, lon: null } };
const tripOf = async (actor: UserActor, over: Partial<typeof tripInput> = {}) => unwrap(await addTrip(actor, { ...tripInput, ...over })).id;

/** Two of Sam's receipts, 42.10 and 18.00, the second with no account. */
async function two() {
  const ids = [await receiptOf(sam), await receiptOf(sam, { vendor: "Maple Diner", date: "2026-12-01", total: "18.00", paidBy: "own", splits: [] })];
  return { ids, press: { key: uuidv7(), receiptIds: ids, totalCents: 6010, summary: true, order: "date" as const, mark: true } };
}
const states = async (ids: string[]) => Promise.all(ids.map(async (id) => (await ownerDb().select({ s: receipt.state }).from(receipt).where(eq(receipt.id, id)))[0]?.s));
const tripState = async (id: string) => (await ownerDb().select({ s: receiptTrip.state }).from(receiptTrip).where(eq(receiptTrip.id, id)))[0]!.s;
const handIns = () => ownerDb().select().from(receiptHandIn);
const pagesOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();
const attached = (n = 0) => new Uint8Array(Buffer.from(sent()[n]!.attachments[0]!.content, "base64"));
const reasons = async () => (await auditEvents()).filter((e) => e.action === "receipt_report.email_failed").map((e) => (e.details as { reason: string }).reason);

describe("Create PDF", () => {
  it("hands in what is ticked, one with no account too, and its PDF is made from that hand-in", async () => {
    const { ids } = await two();
    const later = await receiptOf(sam, { vendor: "Hillside Books", total: "5.00" });
    const done = unwrap(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 }));
    expect(await states([...ids, later])).toEqual(["handed_in", "handed_in", "to_hand_in"]);
    const cookie = await login("sam@example.org");
    const open = await myExport(new Request(`http://localhost/receipts/export?kind=pdf&handIn=${done.handInId}`, { headers: { cookie } }));
    expect(open.headers.get("Content-Disposition")).toMatch(/^inline/);
    // The summary and a page for each of the two.
    expect(await pagesOf(new Uint8Array(await open.arrayBuffer()))).toBe(3);
    unwrap(await takeBack(sam, done.handInId));
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("hands in nothing when something changed after the page loaded, or still needs checking", async () => {
    const { ids } = await two();
    unwrap(await saveReceipt(sam, ids[0]!, { vendor: "Paper Lantern Supply", date: "2026-12-08", total: "50.00", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "church_card", splits: [], suggestedAccountId: null }));
    expect((await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 })).ok).toBe(false);
    await ownerDb().update(receipt).set({ draft: true }).where(eq(receipt.id, ids[0]!));
    expect((await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6800 })).ok).toBe(false);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("all of the receipts can be asked for without the trips", async () => {
    await two();
    await tripOf(sam);
    const cookie = await login("sam@example.org");
    const csv = await (await myExport(new Request("http://localhost/receipts/export?kind=csv&all=receipts", { headers: { cookie } }))).text();
    expect(csv).toContain("Paper Lantern Supply");
    expect(csv).not.toContain("Hospital visit");
    expect(await handIns()).toHaveLength(0);
  });

  it("needs an account as before while Finance is in use, and nothing is emailed", async () => {
    const { ids, press } = await two();
    const trip = await tripOf(sam);
    await setFinance(finId, true);
    expect(refusal(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 }))).toMatch(/isn't ready/);
    expect(refusal(await emailReceipts(sam, press))).toMatch(/Finance is in use/);
    expect(refusal(await handInMileage(sam, { from: "", to: "", tripIds: [trip], totalCents: 1498 }))).toMatch(/Finance is in use/);
    expect(refusal(await emailMileage(sam, { key: uuidv7(), from: "", to: "", tripIds: [trip], totalCents: 1498 }))).toMatch(/Finance is in use/);
    unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [trip], totalCents: 5708 }));
    expect(sent()).toHaveLength(0);
  });

  it("a page left open when Finance comes into use hands in nothing, and Finance's PDF keeps its title", async () => {
    const { ids } = await two();
    const titleOf = async (handInId: string) => {
      const cookie = await login("sam@example.org");
      const res = await myExport(new Request(`http://localhost/receipts/export?kind=pdf&handIn=${handInId}`, { headers: { cookie } }));
      return (await PDFDocument.load(new Uint8Array(await res.arrayBuffer()), { updateMetadata: false })).getTitle();
    };
    const done = unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210, asBefore: true }));
    expect(await titleOf(done.handInId)).toBe("Receipts");
    unwrap(await takeBack(sam, done.handInId));
    await setFinance(finId, true);
    expect(refusal(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210, asBefore: true }))).toMatch(/Finance is in use/);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await titleOf(unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210 })).handInId)).toBe("Receipts and mileage");
  });

  it("says how many have a picture the PDF can't show", async () => {
    const { ids } = await two();
    await ownerDb().update(receiptFile).set({ mediaType: "image/heic", readableKey: null }).where(eq(receiptFile.receiptId, ids[0]!));
    expect(unwrap(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010, asBefore: true }))).toMatchObject({ count: 2, unprinted: 1 });
  });

  it("counts the receipts' and the trips' money apart", async () => {
    await two();
    await tripOf(sam);
    expect(await getHandInSummary(sam)).toMatchObject({ count: 3, receipts: 2, cents: 7508, receiptCents: 6010, tripCents: 1498 });
  });
});

describe("Email it", () => {
  it("sends the PDF as the old app did, then hands in what it held", async () => {
    const { ids, press } = await two();
    const done = unwrap(await emailReceipts(sam, press));
    expect(done).toEqual({ sentTo: [OFFICE], count: 2, marked: 2, handInId: press.key, unmarked: null });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: [OFFICE], cc: ["sam@example.org"], reply_to: "sam@example.org", subject: "Expense report from Sam Staff: 2 expenses, $60.10" });
    expect(sent()[0]!.text).toBe("Sam Staff sent an expense report with 2 receipts totaling $60.10 (Dec 1, 2026 to Dec 8, 2026).\n\nThe receipts are in the attached PDF. Reply to this email to reach Sam Staff.");
    expect(sent()[0]!.attachments[0]).toMatchObject({ content_type: "application/pdf", filename: expect.stringMatching(/^receipts-\d{4}-\d\d-\d\d\.pdf$/) });
    expect(await pagesOf(attached())).toBe(3);
    expect(await states(ids)).toEqual(["handed_in", "handed_in"]);
    // Undo works as for any other, and knows that the email has gone.
    expect((await getHandInScreen(sam))!.waiting).toMatchObject([{ id: press.key, emailed: true }]);
    unwrap(await takeBack(sam, done.handInId!));
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("records who, how many items and how many addresses, and never an address or a shop", async () => {
    const { press } = await two();
    unwrap(await emailReceipts(sam, press));
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt_report."));
    expect(events.find((e) => e.action === "receipt_report.emailed")).toMatchObject({ actorUserId: sam.userId, details: { kind: "receipts", count: 2, addresses: 1, marked: 2, handInId: press.key } });
    for (const e of events) expect(nonIdDetails(e.details as Record<string, unknown>, new Set(["receipts"]))).toEqual([]);
  });

  it("pressed twice, or tried again after the answer was lost, sends once and hands in once", async () => {
    const { ids, press } = await two();
    const both = await Promise.all([emailReceipts(sam, press), emailReceipts(sam, press)]);
    for (const r of both) expect(unwrap(r)).toMatchObject({ marked: 2, handInId: press.key });
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2, handInId: press.key });
    expect(sent()).toHaveLength(1);
    expect(await handIns()).toHaveLength(1);
    expect(await states(ids)).toEqual(["handed_in", "handed_in"]);
  });

  it("pressed twice, with one done in the middle of the other: both say it was sent", async () => {
    const { ids, press } = await two();
    between.run = async () => expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2 });
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2, handInId: press.key });
    expect(between.run).toBeNull();
    expect(sent()).toHaveLength(1);
    expect(await handIns()).toHaveLength(1);
    expect(await states(ids)).toEqual(["handed_in", "handed_in"]);
  });

  it("marks nothing when the service refuses it or cannot be reached", async () => {
    const { ids, press } = await two();
    service.next = [
      { data: null, error: { name: "validation_error", message: "no", statusCode: 422 } },
      { data: null, error: { name: "application_error", message: "no", statusCode: null } },
      { data: null, error: { name: "rate_limit_exceeded", message: "no", statusCode: 429 } },
    ];
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.refused);
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.down);
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.down);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await handIns()).toHaveLength(0);
    expect(sent()).toHaveLength(0);
    expect(await reasons()).toEqual(["refused", "down", "down"]);
  });

  it("timed out after it was taken: marks nothing, and the same press again sends no second one and marks them", async () => {
    const { ids, press } = await two();
    service.next = ["lost"];
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.down);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    await new Promise((r) => setTimeout(r, 1100));
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2 });
    expect(sent()).toHaveLength(1);
    expect(await states(ids)).toEqual(["handed_in", "handed_in"]);
  });

  it("timed out, then changed: the key no longer fits, so it says to look for the copy and marks nothing", async () => {
    const { ids, press } = await two();
    service.next = ["lost"];
    await emailReceipts(sam, press);
    await ownerDb().update(receipt).set({ purpose: "Retreat" }).where(eq(receipt.id, ids[0]!));
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.used);
    expect(sent()).toHaveLength(1);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("an undone hand-in's key does not send or mark again", async () => {
    const { ids, press } = await two();
    unwrap(await emailReceipts(sam, press));
    unwrap(await takeBack(sam, press.key));
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.used);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    // Another press is another email.
    expect(unwrap(await emailReceipts(sam, { ...press, key: uuidv7() }))).toMatchObject({ marked: 2 });
    expect(sent()).toHaveLength(2);
  });

  it("sends nothing when something changed since the page loaded", async () => {
    const { ids, press } = await two();
    expect(refusal(await emailReceipts(sam, { ...press, totalCents: 6011 }))).toMatch(/changed since/);
    unwrap(await deleteReceipt(sam, ids[1]!));
    expect(refusal(await emailReceipts(sam, press))).toMatch(/isn't there any more/);
    unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210 }));
    expect(refusal(await emailReceipts(sam, { ...press, receiptIds: [ids[0]!], totalCents: 4210 }))).toMatch(/already handed in/);
    expect(sent()).toHaveLength(0);
  });

  it.each([
    ["the total", { totalCents: 9900 }],
    ["the shop, at the same total", { vendor: "Corner Hardware" }],
  ])("marks nothing when %s changed while it was sending, and says so", async (_name, set) => {
    const { ids, press } = await two();
    service.onTaken = async () => {
      await ownerDb().update(receipt).set(set).where(eq(receipt.id, ids[0]!));
    };
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 0, handInId: null, unmarked: "changed" });
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await handIns()).toHaveLength(0);
    expect((await auditEvents()).find((e) => e.action === "receipt_report.emailed")!.details).toMatchObject({ marked: 0, unmarked: "changed" });
  });

  it("when the save fails after it went, says it went; the same press again marks them without sending", async () => {
    const { ids, press } = await two();
    service.onTaken = async () => {
      await ownerDb().execute(sql`REVOKE INSERT ON receipt_hand_in FROM hiring_app`);
    };
    const first = await emailReceipts(sam, press);
    await ownerDb().execute(sql`GRANT INSERT ON receipt_hand_in TO hiring_app`);
    expect(unwrap(first)).toMatchObject({ count: 2, marked: 0, unmarked: "save" });
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2, unmarked: null });
    expect(sent()).toHaveLength(1);
  });

  it("with “Mark them handed in” off, sends and changes nothing", async () => {
    const { ids, press } = await two();
    expect(unwrap(await emailReceipts(sam, { ...press, mark: false }))).toMatchObject({ count: 2, marked: 0, handInId: null, unmarked: null });
    expect(sent()).toHaveLength(1);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("too big to email: a photo or a PDF receipt past the limit is refused, never left out", async () => {
    const { ids, press } = await two();
    const [file] = await ownerDb().select().from(receiptFile).where(eq(receiptFile.receiptId, ids[0]!));
    const large = new Uint8Array(EMAIL_PDF_BYTES + 1);
    large.set(JPEG);
    await files.put(file!.readableKey!, large, { contentType: "image/jpeg", size: large.byteLength });
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.tooBig);
    await ownerDb().execute(sql`UPDATE receipt_file SET kind = 'pdf', media_type = 'application/pdf', readable_key = NULL, thumbnail_key = NULL, size_bytes = ${40 * 1024 * 1024} WHERE id = ${file!.id}`);
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.tooBig);
    expect(sent()).toHaveLength(0);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await reasons()).toEqual(["too_big", "too_big"]);
  });

  it("a picture that can't be read, or can't be printed, is never sent as a page without it", async () => {
    const { ids, press } = await two();
    const [file] = await ownerDb().select().from(receiptFile).where(eq(receiptFile.receiptId, ids[0]!));
    await files.delete(file!.readableKey!);
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.noPage("Paper Lantern Supply, 12/08/2026"));
    await ownerDb().update(receiptFile).set({ mediaType: "image/heic", readableKey: null }).where(eq(receiptFile.id, file!.id));
    expect(refusal(await emailReceipts(sam, press))).toMatch(/Paper Lantern Supply/);
    expect(sent()).toHaveLength(0);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await reasons()).toEqual(["no_page", "no_page"]);
    // One that never had a file has a page that says so.
    await ownerDb().delete(receiptFile).where(eq(receiptFile.id, file!.id));
    expect(unwrap(await emailReceipts(sam, press))).toMatchObject({ marked: 2 });
  });

  it("someone else's receipts can't be sent, marked or printed", async () => {
    const { ids, press } = await two();
    expect((await emailReceipts(lee, press)).ok).toBe(false);
    expect((await handIn(lee, { receiptIds: ids, tripIds: [], totalCents: 6010 })).ok).toBe(false);
    unwrap(await emailReceipts(sam, press));
    // Sam's key in Lee's hands finds nothing of Sam's.
    expect(refusal(await emailReceipts(lee, press))).toBe(EMAIL_WORDS.used);
    const cookie = await login("lee@example.org");
    expect((await myExport(new Request(`http://localhost/receipts/export?kind=pdf&handIn=${press.key}`, { headers: { cookie } }))).status).toBe(404);
    expect(sent()).toHaveLength(1);
    expect(refusal(await emailReceipts(null, press).catch(() => ({ ok: false as const, error: { code: "x", message: "refused" } })))).toBe("refused");
  });

  it("stops at the hour's limit", async () => {
    const { ids, press } = await two();
    for (let i = 0; i < REPORT_EMAILS_PER_HOUR; i++) unwrap(await emailReceipts(sam, { ...press, key: uuidv7(), mark: false }));
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.limit);
    expect(sent()).toHaveLength(REPORT_EMAILS_PER_HOUR);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });
});

describe("where reports go", () => {
  it("is the church's until one chooses one's own, and follows the church's when it changes", async () => {
    const { press } = await two();
    const to = async (actor: UserActor) => sendsTo((await getReportEmails(actor))!);
    unwrap(await setMyReportEmails(lee, "Lee@Example.org; b@example.org"));
    unwrap(await setChurchReportEmails(admin, "new@example.org, second@example.org"));
    expect(await to(sam)).toEqual(["new@example.org", "second@example.org"]);
    expect(await to(lee)).toEqual(["lee@example.org", "b@example.org"]);
    unwrap(await emailReceipts(sam, press));
    expect(sent()[0]!.to).toEqual(["new@example.org", "second@example.org"]);
    // Clearing one's own goes back to the church's.
    unwrap(await setMyReportEmails(lee, " "));
    expect(await to(lee)).toEqual(["new@example.org", "second@example.org"]);
    expect(nonIdDetails(Object.assign({}, ...(await auditEvents()).filter((e) => /report_emails_set/.test(e.action)).map((e) => e.details)), new Set())).toEqual([]);
  });

  it("with none set, nothing is sent or marked", async () => {
    unwrap(await setChurchReportEmails(admin, ""));
    expect(await getChurchReportEmails(admin)).toEqual([]);
    const { ids, press } = await two();
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.noAddress);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("one's own address there gets no second copy", async () => {
    unwrap(await setMyReportEmails(sam, `${OFFICE} sam@example.org`));
    const { press } = await two();
    unwrap(await emailReceipts(sam, press));
    expect(sent()[0]!.to).toEqual([OFFICE, "sam@example.org"]);
    expect(sent()[0]).not.toHaveProperty("cc");
  });

  it("takes up to five, typed with commas, semicolons or spaces; only an admin or finance sets the church's", async () => {
    expect(parseReportEmails("A@example.org, a@example.org;b@example.org\nc@example.org")).toEqual({ list: ["a@example.org", "b@example.org", "c@example.org"] });
    expect(refusal(await setMyReportEmails(sam, "office"))).toBe("“office” doesn’t look like an email address.");
    expect(refusal(await setChurchReportEmails(admin, [1, 2, 3, 4, 5, 6].map((n) => `p${n}@example.org`).join()))).toBe("Up to 5 addresses.");
    expect((await setChurchReportEmails(sam, "sam@example.org")).ok).toBe(false);
    expect(await getChurchReportEmails(admin)).toEqual([OFFICE]);
  });
});

describe("the mileage report", () => {
  const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
  /** What the page shows for a period, as the browser sends it. */
  async function shown(actor: UserActor, range = DECEMBER) {
    const trips = (await getMileage(actor))!.trips.filter((t) => inRange(t.date, range));
    return { ...range, tripIds: trips.map((t) => t.id), totalCents: summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate }))).cents };
  }
  /** One handed in, one new, one with no rate, and one in another month. */
  async function mixed() {
    unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2025-01-01", to: "2025-06-30" }));
    const old = await tripOf(sam, { purpose: "Camp visit" });
    unwrap(await handIn(sam, { receiptIds: [], tripIds: [old], totalCents: 1498 }));
    return { old, fresh: await tripOf(sam, { date: "2026-12-05" }), unrated: await tripOf(sam, { date: "2025-12-05", purpose: "Conference" }), november: await tripOf(sam, { date: "2026-11-20" }) };
  }
  const WIDE = { from: "2025-12-01", to: "2026-12-31" };

  it("prints every trip of the period and hands in only the new ones with a rate", async () => {
    const t = await mixed();
    const range = { from: "2025-12-01", to: "2026-12-04" };
    // Handed in and unrated only: nothing left to mark, and the report can still be made.
    expect(unwrap(await handInMileage(sam, { ...(await shown(sam, range)), tripIds: (await shown(sam, range)).tripIds }))).toMatchObject({ marked: 1, trips: 3 });
    expect(await tripState(t.november)).toBe("handed_in");
    const done = unwrap(await handInMileage(sam, await shown(sam, WIDE)));
    expect(done).toMatchObject({ marked: 1, trips: 4 });
    expect([await tripState(t.old), await tripState(t.fresh), await tripState(t.unrated)]).toEqual(["handed_in", "handed_in", "to_hand_in"]);
    const report = (await getMileageReport(sam, { ...WIDE, made: done.handInId }))!;
    expect(report.trips.map((x) => x.date)).toEqual(["2025-12-05", "2026-11-20", "2026-12-03", "2026-12-05"]);
    const rows = mileageRows(report);
    expect(MILEAGE_COLUMNS).toHaveLength(rows[0]!.length);
    expect(rows[0]).toEqual(["2025-12-05", "Conference", "Church", "Maple Diner, 10 Oak Avenue", "Yes", { n: 10.7, dp: 2 }, { n: 21.4, dp: 2 }, "no rate", ""]);
    expect(rows[4]).toEqual(["", "TOTAL (rounded once)", "", "", "", "", { n: 85.6, dp: 2 }, "", { n: 44.94, dp: 2 }]);
    expect(rows[5]![1]).toBe("Sam Staff Dec 1, 2025 to Dec 31, 2026");
    // Undo gives back only what this press marked.
    unwrap(await takeBack(sam, done.handInId!));
    expect([await tripState(t.old), await tripState(t.fresh)]).toEqual(["handed_in", "to_hand_in"]);
    // With all but the unrated handed in, there is nothing to mark.
    unwrap(await handInMileage(sam, await shown(sam)));
    expect(unwrap(await handInMileage(sam, await shown(sam, WIDE)))).toEqual({ handInId: null, marked: 0, trips: 4 });
  });

  it("its PDF holds what was marked, not a trip that came after", async () => {
    const first = await tripOf(sam);
    const done = unwrap(await handInMileage(sam, await shown(sam)));
    const later = await tripOf(sam, { date: "2026-12-09" });
    const idsOf = async (made: string | null) => (await getMileageReport(sam, { ...DECEMBER, made }))!.trips.map((t) => (t as unknown as { id: string }).id);
    expect(await idsOf(done.handInId)).toEqual([first]);
    expect(await idsOf(null)).toEqual([first, later]);
    unwrap(await handInMileage(sam, await shown(sam)));
    expect(await idsOf(done.handInId)).toEqual([first]);
    // On its own, an earlier hand-in prints its trips.
    expect((await getMileageReport(sam, { handInId: done.handInId! }))!).toMatchObject({ period: "Dec 3, 2026", trips: [{ date: "2026-12-03" }] });
    expect((await getMileageHandIns(sam)).map((h) => h.content.trips.length)).toEqual([1, 1]);
    expect((await getHandInScreen(sam))!.waiting).toHaveLength(2);
  });

  it("marks nothing when a trip came or went since the page loaded, or for someone else", async () => {
    const id = await tripOf(sam);
    const seen = await shown(sam);
    expect((await handInMileage(lee, seen)).ok).toBe(false);
    expect((await emailMileage(lee, { ...seen, key: uuidv7() })).ok).toBe(false);
    const extra = await tripOf(sam, { date: "2026-12-09" });
    expect(refusal(await handInMileage(sam, seen))).toMatch(/changed since/);
    unwrap(await deleteTrip(sam, extra));
    expect(refusal(await handInMileage(sam, { ...seen, totalCents: 1 }))).toMatch(/changed since/);
    expect(await tripState(id)).toBe("to_hand_in");
    expect(sent()).toHaveLength(0);
  });

  it("emails it as the old app did and hands in its trips, once for one press", async () => {
    const id = await tripOf(sam);
    const press = { ...(await shown(sam)), key: uuidv7() };
    expect(unwrap(await emailMileage(sam, press))).toEqual({ sentTo: [OFFICE], count: 1, marked: 1, handInId: press.key, unmarked: null });
    unwrap(await emailMileage(sam, press));
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ subject: "Mileage report from Sam Staff: Dec 1, 2026 to Dec 31, 2026", cc: ["sam@example.org"] });
    expect(sent()[0]!.text).toContain("sent a mileage report for Dec 1, 2026 to Dec 31, 2026 (1 trip).");
    expect(await pagesOf(attached())).toBe(1);
    expect(await tripState(id)).toBe("handed_in");
  });

  it("the same press again still says how many it held, and names no address", async () => {
    await mixed();
    const press = { ...(await shown(sam, WIDE)), key: uuidv7() };
    const first = unwrap(await emailMileage(sam, press));
    expect(first).toMatchObject({ sentTo: [OFFICE], count: 4 });
    expect(first.marked).toBeLessThan(4);
    unwrap(await setChurchReportEmails(admin, "other@example.org"));
    expect(unwrap(await emailMileage(sam, press))).toEqual({ ...first, sentTo: null });
    expect(sent()).toHaveLength(1);
  });

  it("comes as a PDF, CSV or Excel file, for its owner alone, and a spreadsheet marks nothing", async () => {
    const id = await tripOf(sam);
    const get = async (cookie: string, query: string) => mileageReport(new Request(`http://localhost/receipts/mileage/report?${query}`, { headers: { cookie } }));
    const mine = await login("sam@example.org");
    const csv = await get(mine, "kind=csv&from=2026-12-01&to=2026-12-31");
    expect(csv.headers.get("Content-Disposition")).toMatch(/^attachment; filename="mileage-report-.*\.csv"$/);
    expect(await csv.text()).toContain("Hospital visit");
    expect((await get(mine, "kind=xlsx&from=&to=")).status).toBe(200);
    const pdf = await get(mine, "kind=pdf&from=&to=");
    expect(pdf.headers.get("Content-Disposition")).toMatch(/^inline/);
    expect(await pagesOf(new Uint8Array(await pdf.arrayBuffer()))).toBe(1);
    expect(await tripState(id)).toBe("to_hand_in");
    for (const bad of ["kind=pdf&from=x&to=", "kind=doc&from=&to=", "kind=pdf&from=2020-01-01&to=2020-01-31", "kind=pdf&handIn=nope"]) expect((await get(mine, bad)).status, bad).toBe(404);
    const done = unwrap(await handInMileage(sam, await shown(sam)));
    const theirs = await login("lee@example.org");
    for (const query of ["kind=pdf&from=&to=", `kind=pdf&handIn=${done.handInId}`, `kind=pdf&from=&to=&made=${done.handInId}`]) expect((await get(theirs, query)).status, query).toBe(404);
  });

  it("runs over several pages with long names, and no trips at all", async () => {
    const trip = { date: "2026-12-03", purpose: "A long visit ".repeat(20), from: { label: "Kościół, 1 Oak Avenue", lat: null, lon: null }, to: null, roundTrip: false, miles: 100, totalMiles: 100, rate: 7000 };
    expect(await pagesOf(await mileagePdf({ personName: "Sam Staff", period: "All dates", trips: Array.from({ length: 90 }, () => trip) }))).toBeGreaterThan(2);
    expect(await pagesOf(await mileagePdf({ personName: "", period: "All dates", trips: [] }))).toBe(1);
  });
});

describe("the parts", () => {
  it("base64Within is the file as base64 however it arrives, or null past the limit", async () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256);
    for (const size of [1, 2, 3, 4, 5, 7, 100, 1000]) {
      const stream = () => new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
      expect((await base64Within(stream(), 1000))!.join(""), String(size)).toBe(Buffer.from(bytes).toString("base64"));
      expect(await base64Within(stream(), 999)).toBeNull();
    }
  });

  it("the bar opens the report on a period that holds everything to hand in", () => {
    const shown = { period: "this_month" as const, custom: DECEMBER_RANGE };
    expect(periodHolding(["2026-12-02"], "2026-12-24", shown)).toEqual(shown);
    expect(periodHolding(["2026-11-02"], "2026-12-24", shown)).toMatchObject({ period: "last_month" });
    expect(periodHolding(["2026-12-02", "2026-10-09"], "2026-12-24", shown)).toEqual({ period: "custom", custom: { from: "2026-10-09", to: "2026-12-02" } });
    expect(periodLabel({ from: "", to: "" })).toBe("All dates");
  });
});
const DECEMBER_RANGE = { from: "2026-12-01", to: "2026-12-31" };
