/** The rows of My receipts. */

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { notesFor } from "@/data/receipts/hand-in";
import { type PaidBy, type ReadingState, type ReceiptState } from "@/data/receipts/model";
import { receipt, receiptAccount, receiptFile, receiptSplit } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { own } from "./receipts-own";

export type ReceiptListRow = {
  id: string;
  vendor: string;
  date: string | null;
  totalCents: number | null;
  state: ReceiptState;
  draft: boolean;
  paidBy: PaidBy;
  reading: ReadingState;
  purpose: string;
  /** What it was paid with, as read or typed: the search looks here too. */
  paymentMethod: string | null;
  /** The church day it was handed in, if it is. */
  handedInDay: string | null;
  /** The note finance sent it back with, if it was. */
  sentBackNote: string | null;
  /** The first picture of a receipt still to be checked, when it has a small one. */
  thumbFileId: string | null;
  accounts: { number: string; name: string }[];
};

export async function listReceiptRows(actor: Actor | null): Promise<ReceiptListRow[] | null> {
  return own(
    actor,
    "receipt.listed",
    null,
    async (tx, a) => {
      const rows = await tx.select().from(receipt).where(eq(receipt.ownerId, a.userId)).orderBy(sql`${receipt.date} desc nulls first`, desc(receipt.createdAt));
      const ids = rows.map((r) => r.id);
      const splits = ids.length
        ? await tx
            .select({ receiptId: receiptSplit.receiptId, number: receiptAccount.number, name: receiptAccount.name })
            .from(receiptSplit)
            .innerJoin(receiptAccount, eq(receiptAccount.id, receiptSplit.accountId))
            .where(inArray(receiptSplit.receiptId, ids))
            .orderBy(asc(receiptSplit.position))
        : [];
      const drafts = rows.filter((r) => r.draft).map((r) => r.id);
      const thumbs = drafts.length
        ? await tx
            .select({ receiptId: receiptFile.receiptId, id: receiptFile.id })
            .from(receiptFile)
            .where(and(inArray(receiptFile.receiptId, drafts), sql`${receiptFile.thumbnailKey} is not null`))
            .orderBy(asc(receiptFile.position))
        : [];
      const notes = await notesFor(tx, a.userId);
      return rows.map((r) => ({
        purpose: r.purpose,
        paymentMethod: r.paymentMethod,
        handedInDay: r.handedInAt ? churchDate(r.handedInAt) : null,
        sentBackNote: notes.get(r.id) ?? null,
        thumbFileId: thumbs.find((t) => t.receiptId === r.id)?.id ?? null,
        id: r.id,
        vendor: r.vendor,
        date: r.date,
        totalCents: r.totalCents,
        state: r.state,
        draft: r.draft,
        paidBy: r.paidBy,
        reading: r.readingState,
        accounts: splits.filter((s) => s.receiptId === r.id).map((s) => ({ number: s.number, name: s.name })),
      }));
    },
    (rows) => ({ count: rows.length }),
  );
}
