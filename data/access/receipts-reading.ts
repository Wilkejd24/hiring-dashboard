/** Having a receipt's files read automatically, the first time or again. */

import { and, asc, count, eq, gt, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { AI_DRAFT_MODEL } from "@/data/platform/ai";
import { AiReceiptError, getAiReceiptService, type ReceiptInputFile } from "@/data/platform/ai-receipt-reading";
import { type Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { listAccounts, listChartYears, type Account } from "@/data/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { RECEIPT_READ_PDF_BYTES, RECEIPT_READ_PDF_PAGES, RECEIPT_READS_PER_DAY, type ReadingState } from "@/data/receipts/model";
import { centsToInput } from "@/data/receipts/money";
import { draftFromReading } from "@/data/receipts/reading";
import { receipt, receiptFile, receiptLineItem, receiptReading } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { own, ownReceiptTx } from "./receipts-own";

/** How long one reading may be in flight before another may start. */
const IN_FLIGHT_MS = 90_000;

/** Notes that a reading of this receipt starts, unless one is in flight or the person has had a day's readings. */
async function beginReadingTx(tx: Tx, ownerId: string, id: string): Promise<{ stop: "busy" | "limit" } | { job: ReadingJob }> {
  const [running] = await tx
    .select({ id: receiptReading.id })
    .from(receiptReading)
    .where(and(eq(receiptReading.receiptId, id), isNull(receiptReading.durationMs), gt(receiptReading.createdAt, new Date(Date.now() - IN_FLIGHT_MS))))
    .limit(1);
  if (running) return { stop: "busy" as const };
  const [{ n }] = await tx
    .select({ n: count() })
    .from(receiptReading)
    .innerJoin(receipt, eq(receipt.id, receiptReading.receiptId))
    .where(and(eq(receipt.ownerId, ownerId), gt(receiptReading.createdAt, new Date(Date.now() - 86_400_000))));
  if (n >= RECEIPT_READS_PER_DAY) return { stop: "limit" as const };
  const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id)).orderBy(asc(receiptFile.position), asc(receiptFile.createdAt));
  const today = churchDate(new Date());
  const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(today));
  const chart = year === null ? [] : (await listAccounts(tx, year)).filter((c) => !c.retired);
  const readingId = uuidv7();
  await tx.insert(receiptReading).values({ id: readingId, receiptId: id, model: AI_DRAFT_MODEL });
  return { job: { readingId, files, chart, today } };
}

type ReadingJob = { readingId: string; files: (typeof receiptFile.$inferSelect)[]; chart: Account[]; today: string };

/** Sends the files to be read. Nothing is kept here and nothing is logged but an error code. */
async function readFiles(service: NonNullable<ReturnType<typeof getAiReceiptService>>, { files, chart, today }: ReadingJob) {
  const began = Date.now();
  let attempts = 0;
  let errorCode: string | null = null;
  let draft: ReturnType<typeof draftFromReading> | null = null;
  try {
    const input: ReceiptInputFile[] = [];
    let pdfPageCount = 0;
    let pdfBytes = 0;
    for (const f of files) {
      const isPdf = f.kind === "pdf";
      const key = isPdf ? f.originalKey : f.readableKey;
      if (!key) continue;
      if (isPdf) {
        pdfPageCount += f.pages ?? 1;
        pdfBytes += f.sizeBytes;
        if (pdfPageCount > RECEIPT_READ_PDF_PAGES || pdfBytes > RECEIPT_READ_PDF_BYTES) continue;
      }
      const stored = await getFileStore().get(key);
      if (stored) input.push({ mediaType: isPdf ? "application/pdf" : "image/jpeg", bytes: new Uint8Array(await new Response(stored.body).arrayBuffer()) });
    }
    if (input.length === 0) errorCode = "nothing_readable";
    else {
      const answer = await service.readReceipt({ files: input, accounts: chart.map((c) => ({ number: c.number, name: c.name })), today });
      attempts = answer.attempts;
      draft = draftFromReading(answer.result);
    }
  } catch (error) {
    errorCode = error instanceof AiReceiptError ? error.code : "unknown";
    attempts = error instanceof AiReceiptError ? error.attempts : attempts;
    console.error("receipt.reading_failed", { error: errorCode });
  }
  return { draft, attempts, errorCode, durationMs: Date.now() - began };
}

export type ReadOutcome = { state: ReadingState | "busy" | "limit" };

/**
 * Reads a draft receipt that waits to be read (`pending`), or again after a failure. The result fills only a draft that
 * the person has not saved; the check page keeps what they typed. The model's answer is not kept and nothing is logged
 * but an error code.
 */
export async function readReceipt(actor: Actor | null, id: string): Promise<ReadOutcome | null> {
  const service = getAiReceiptService();
  const start = await own(actor, "receipt.read", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    const none = (state: ReadOutcome["state"]) => ({ state, job: null });
    if (!row.draft || row.state !== "to_hand_in" || (row.readingState !== "pending" && row.readingState !== "failed")) return none(row.readingState);
    if (!service) {
      await tx.update(receipt).set({ readingState: "skipped", updatedAt: new Date() }).where(eq(receipt.id, id));
      return none("skipped");
    }
    const begun = await beginReadingTx(tx, a.userId, id);
    if ("stop" in begun) {
      if (begun.stop === "limit") await tx.update(receipt).set({ readingState: "failed", updatedAt: new Date() }).where(eq(receipt.id, id));
      return none(begun.stop);
    }
    await tx.update(receipt).set({ readingState: "pending", updatedAt: new Date() }).where(eq(receipt.id, id));
    return { state: "pending" as const, job: begun.job };
  });
  if (!start) return null;
  if (!start.job || !service) return { state: start.state };

  const { readingId, files } = start.job;
  const { draft, attempts, errorCode, durationMs } = await readFiles(service, start.job);

  const end = await own(actor, "receipt.reading_finished", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    await tx.update(receiptReading).set({ durationMs, attempts, errorCode }).where(eq(receiptReading.id, readingId));
    if (!row.draft || row.state !== "to_hand_in") return { state: row.readingState };
    const now = await tx.select({ id: receiptFile.id }).from(receiptFile).where(eq(receiptFile.receiptId, id));
    // A page came in while this was being read: read them all again.
    if (now.length !== files.length) return { state: "pending" as const };
    if (!draft) {
      await tx.update(receipt).set({ readingState: "failed", updatedAt: new Date() }).where(eq(receipt.id, id));
      return { state: "failed" as const };
    }
    await tx
      .update(receipt)
      .set({ ...draft.fields, readingState: "ok", updatedAt: new Date() })
      .where(eq(receipt.id, id));
    await tx.delete(receiptLineItem).where(eq(receiptLineItem.receiptId, id));
    if (draft.lines.length) await tx.insert(receiptLineItem).values(draft.lines.map((l, position) => ({ id: uuidv7(), receiptId: id, position, ...l })));
    return { state: "ok" as const };
  });
  return end;
}

/** What a second reading found, as the form takes it. Only what could be read is here. */
export type ReadAgain =
  | { state: "ok"; fields: Partial<Record<"vendor" | "date" | "total" | "tax" | "tip" | "paymentMethod" | "cardLast4", string>> }
  | { state: "busy" | "limit" | "failed" };

/**
 * Story 21.12: a saved receipt read again, after a page was added. What it finds is given to the form and saved only
 * when the person presses Save; the lines read from the receipt, which only show, are replaced now.
 */
export async function readReceiptAgain(actor: Actor | null, id: string): Promise<ActionResult<ReadAgain>> {
  const gone = () => fail<ReadAgain>("not_found", "This receipt was not found.");
  const service = getAiReceiptService();
  // Who may is settled first; only then whether reading is on.
  const start = await own(actor, "receipt.read", id, async (tx, a) => {
    if (!service) return { off: true as const };
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    if (row.draft || row.state !== "to_hand_in") return { refused: true as const };
    return beginReadingTx(tx, a.userId, id);
  });
  if (!start) return gone();
  if ("off" in start || !service) return fail("off", "Automatic reading is off.");
  if ("refused" in start) return fail("handed_in", "This receipt can't be read again.");
  if ("stop" in start) return ok({ state: start.stop });

  const { readingId } = start.job;
  const { draft, attempts, errorCode, durationMs } = await readFiles(service, start.job);
  const done = await own(actor, "receipt.reading_finished", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    await tx.update(receiptReading).set({ durationMs, attempts, errorCode }).where(eq(receiptReading.id, readingId));
    if (!draft || row.draft || row.state !== "to_hand_in") return { state: "failed" as const };
    await tx.delete(receiptLineItem).where(eq(receiptLineItem.receiptId, id));
    if (draft.lines.length) await tx.insert(receiptLineItem).values(draft.lines.map((l, position) => ({ id: uuidv7(), receiptId: id, position, ...l })));
    const f = draft.fields;
    const read = {
      vendor: f.vendor,
      date: f.date ?? "",
      total: centsToInput(f.totalCents),
      tax: centsToInput(f.taxCents),
      tip: centsToInput(f.tipCents),
      paymentMethod: f.paymentMethod ?? "",
      cardLast4: f.cardLast4 ?? "",
    };
    return { state: "ok" as const, fields: Object.fromEntries(Object.entries(read).filter(([, v]) => v !== "")) };
  });
  return done ? ok(done) : gone();
}
