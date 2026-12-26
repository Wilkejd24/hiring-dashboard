// Emailing the report.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import { deleteReceipt } from "@/data/access/receipts-add";
import { getHandInScreen, handIn, takeBack } from "@/data/access/receipts-hand-in";
import { EMAIL_PDF_BYTES, EMAIL_WORDS, emailReceipts } from "@/data/access/receipts-report";
import { receipt, receiptFile } from "@/data/receipts/schema";
import { REPORT_EMAILS_PER_HOUR } from "@/data/receipts/search-limit";
import { auditEvents, nonIdDetails, ownerDb } from "./helpers";
import {
  type Answer,
  sent,
  OFFICE,
  sam,
  lee,
  files,
  unwrap,
  login,
  refusal,
  JPEG,
  two,
  states,
  handIns,
  pagesOf,
  attached,
  reasons,
  setUpFile,
} from "./receipts-report-setup";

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

setUpFile(service);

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
