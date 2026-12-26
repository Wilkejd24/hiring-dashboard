/** Everything the check page shows about one receipt. */

import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { getAiReceiptService } from "@/data/platform/ai-receipt-reading";
import { type Tx } from "@/data/platform/db";
import { listAccounts, listChartYears, type Account } from "@/data/receipts/accounts";
import { notesFor } from "@/data/receipts/hand-in";
import { type PaidBy, type ReadingState, type ReceiptState } from "@/data/receipts/model";
import { type Confidence, type ReadingFlags } from "@/data/receipts/reading";
import { receipt, receiptAccount, receiptAccountChoice, receiptFile, receiptLineItem, receiptSplit } from "@/data/receipts/schema";
import type { Choice, Use } from "@/data/receipts/suggest";
import { type Actor } from "./index";
import { own, ownReceiptTx } from "./receipts-own";

export type ReceiptViewFile = { id: string; kind: "image" | "pdf"; mediaType: string; hasReadable: boolean; pages: number | null };

export type ReceiptView = {
  id: string;
  vendor: string;
  date: string | null;
  totalCents: number | null;
  taxCents: number | null;
  tipCents: number | null;
  paymentMethod: string | null;
  cardLast4: string | null;
  purpose: string;
  paidBy: PaidBy;
  state: ReceiptState;
  handedInDay: string | null;
  sentBackNote: string | null;
  draft: boolean;
  reading: ReadingState;
  /** Story 21.12: whether automatic reading is on, so a saved receipt can be read again. */
  canRead: boolean;
  /** Changes whenever a reading or a save changed the row, so the page knows to take new values. */
  stamp: string;
  confidence: Partial<Record<string, Confidence>>;
  totalsDifferenceCents: number | null;
  files: ReceiptViewFile[];
  splits: { accountId: string | null; amountCents: number | null }[];
  lines: { description: string; quantity: number | null; amountCents: number | null }[];
  /** Every chart year, so the page can follow the date without asking again. */
  years: number[];
  accounts: Account[];
  history: Choice[];
  usage: Use[];
  modelNumbers: string[];
  /** Another of this person's receipts with the same file, or the same vendor, date and total. */
  sameFile: { id: string; vendor: string; date: string | null } | null;
  sameReceipt: { id: string; date: string | null } | null;
};

async function chartsTx(tx: Tx) {
  const years = (await listChartYears(tx)).map((y) => y.year);
  const accounts: Account[] = [];
  for (const year of years) accounts.push(...(await listAccounts(tx, year)));
  return { years, accounts };
}

export async function getReceiptView(actor: Actor | null, id: string): Promise<ReceiptView | null> {
  return own(actor, "receipt.viewed", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id);
    if (!row) return null;
    const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id)).orderBy(asc(receiptFile.position), asc(receiptFile.createdAt));
    const splits = await tx
      .select({ accountId: receiptSplit.accountId, amountCents: receiptSplit.amountCents })
      .from(receiptSplit)
      .where(eq(receiptSplit.receiptId, id))
      .orderBy(asc(receiptSplit.position));
    const lines = await tx
      .select({ description: receiptLineItem.description, quantity: receiptLineItem.quantity, amountCents: receiptLineItem.amountCents })
      .from(receiptLineItem)
      .where(eq(receiptLineItem.receiptId, id))
      .orderBy(asc(receiptLineItem.position));
    const charts = await chartsTx(tx);

    // This person's own past choices, by account number so they carry across years.
    const choices = await tx
      .select({
        vendor: receiptAccountChoice.vendorNormalized,
        vendorName: receipt.vendor,
        number: receiptAccount.number,
        at: receiptAccountChoice.createdAt,
        suggested: receiptAccountChoice.suggestedAccountId,
        chosen: receiptAccountChoice.chosenAccountId,
        receiptId: receiptAccountChoice.receiptId,
      })
      .from(receiptAccountChoice)
      .innerJoin(receiptAccount, eq(receiptAccount.id, receiptAccountChoice.chosenAccountId))
      .leftJoin(receipt, eq(receipt.id, receiptAccountChoice.receiptId))
      .where(eq(receiptAccountChoice.ownerId, a.userId))
      .orderBy(desc(receiptAccountChoice.createdAt))
      .limit(500);
    const past = choices.filter((c) => c.receiptId !== id);

    const shas = files.map((f) => f.sha256);
    const [sameFile] = shas.length
      ? await tx
          .select({ id: receipt.id, vendor: receipt.vendor, date: receipt.date })
          .from(receiptFile)
          .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
          .where(and(eq(receipt.ownerId, a.userId), ne(receipt.id, id), inArray(receiptFile.sha256, shas)))
          .orderBy(asc(receipt.createdAt))
          .limit(1)
      : [];
    const [sameReceipt] =
      row.vendorNormalized && row.date && row.totalCents !== null
        ? await tx
            .select({ id: receipt.id, date: receipt.date })
            .from(receipt)
            .where(
              and(eq(receipt.ownerId, a.userId), ne(receipt.id, id), eq(receipt.draft, false), eq(receipt.vendorNormalized, row.vendorNormalized), eq(receipt.date, row.date), eq(receipt.totalCents, row.totalCents)),
            )
            .limit(1)
        : [];
    const flags = (row.flags?.[0] ?? null) as ReadingFlags | null;
    return {
      id: row.id,
      vendor: row.vendor,
      date: row.date,
      totalCents: row.totalCents,
      taxCents: row.taxCents,
      tipCents: row.tipCents,
      paymentMethod: row.paymentMethod,
      cardLast4: row.cardLast4,
      purpose: row.purpose,
      paidBy: row.paidBy,
      state: row.state,
      handedInDay: row.handedInAt ? churchDate(row.handedInAt) : null,
      sentBackNote: (await notesFor(tx, a.userId)).get(row.id) ?? null,
      draft: row.draft,
      reading: row.readingState,
      canRead: getAiReceiptService() !== null,
      stamp: `${row.updatedAt.getTime()}`,
      confidence: (row.confidence ?? {}) as ReceiptView["confidence"],
      totalsDifferenceCents: flags?.totalsDifference ?? null,
      files: files.map((f) => ({
        id: f.id,
        kind: f.kind,
        mediaType: f.mediaType,
        hasReadable: f.readableKey !== null,
        pages: f.pages,
      })),
      splits,
      lines,
      ...charts,
      history: past.map((c) => ({ vendor: c.vendor, vendorName: c.vendorName ?? "", number: c.number, at: c.at.getTime(), correction: c.suggested !== null && c.suggested !== c.chosen })),
      usage: past.map((c) => ({ number: c.number, at: c.at.getTime() })),
      modelNumbers: flags?.modelAccounts ?? [],
      sameFile: sameFile ?? null,
      sameReceipt: sameReceipt ?? null,
    };
  });
}
