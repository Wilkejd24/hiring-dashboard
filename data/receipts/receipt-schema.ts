/** A receipt and what hangs from it: splits, lines, files, readings and account choices. */

import { sql } from "drizzle-orm";
import { boolean, check, doublePrecision, index, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { paidByValues, readingStates, receiptFileKinds, receiptStates, type PaidBy, type ReadingState, type ReceiptFileKind, type ReceiptState } from "./model";
import { utc } from "../core/column-types";
import { createdAt, day, id, listOf, oldId, owner, updatedAt } from "./schema-columns";
import { receiptAccount } from "./chart-schema";

export const receipt = pgTable(
  "receipt",
  {
    id: id(),
    ownerId: owner(),
    name: text("name").notNull().default(""),
    vendor: text("vendor").notNull().default(""),
    vendorNormalized: text("vendor_normalized").notNull().default(""),
    date: day("date"),
    subtotalCents: integer("subtotal_cents"),
    taxCents: integer("tax_cents"),
    tipCents: integer("tip_cents"),
    totalCents: integer("total_cents"),
    currency: text("currency").notNull().default("USD"),
    paymentMethod: text("payment_method"),
    cardLast4: text("card_last4"),
    purpose: text("purpose").notNull().default(""),
    paidBy: text("paid_by").$type<PaidBy>().notNull().default("own"),
    state: text("state").$type<ReceiptState>().notNull().default("to_hand_in"),
    readingState: text("reading_state").$type<ReadingState>().notNull().default("skipped"),
    /** How sure the reading was of each field, and what it flagged (a possible duplicate, a split that does not add up). */
    confidence: jsonb("confidence").$type<Record<string, unknown>>(),
    flags: jsonb("flags").$type<unknown[]>(),
    /** True until the person confirms what was read. */
    draft: boolean("draft").notNull().default(true),
    handedInAt: utc("handed_in_at"),
    /** When it was paid back or marked done. */
    finishedAt: utc("finished_at"),
    exportedAt: utc("exported_at"),
    oldId: oldId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("receipt_id_owner").on(t.id, t.ownerId),
    index("receipt_owner_date_idx").on(t.ownerId, t.date),
    index("receipt_owner_vendor_idx").on(t.ownerId, t.vendorNormalized),
    index("receipt_owner_state_idx").on(t.ownerId, t.state),
    check("receipt_paid_by_allowed", sql`${t.paidBy} in (${listOf(paidByValues)})`),
    check("receipt_state_allowed", sql`${t.state} in (${listOf(receiptStates)})`),
    check("receipt_state_fits_paid_by", sql`(${t.state} <> 'paid_back' or ${t.paidBy} = 'own') and (${t.state} <> 'done' or ${t.paidBy} = 'church_card')`),
    check("receipt_reading_state_allowed", sql`${t.readingState} in (${listOf(readingStates)})`),
    check("receipt_card_last4_shape", sql`${t.cardLast4} is null or ${t.cardLast4} ~ '^[0-9]{4}$'`),
  ],
);

const receiptId = () =>
  uuid("receipt_id")
    .notNull()
    .references(() => receipt.id, { onDelete: "cascade" });

/** How a receipt's total is divided across accounts. */
export const receiptSplit = pgTable(
  "receipt_split",
  {
    id: id(),
    receiptId: receiptId(),
    accountId: uuid("account_id").references(() => receiptAccount.id),
    amountCents: integer("amount_cents"),
    note: text("note"),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("receipt_split_receipt_idx").on(t.receiptId), index("receipt_split_account_idx").on(t.accountId)],
);

export const receiptLineItem = pgTable(
  "receipt_line_item",
  {
    id: id(),
    receiptId: receiptId(),
    description: text("description").notNull().default(""),
    quantity: doublePrecision("quantity"),
    amountCents: integer("amount_cents"),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("receipt_line_item_receipt_idx").on(t.receiptId)],
);

/** A file of a receipt. The original is never changed; the readable copy and thumbnail are made beside it. */
export const receiptFile = pgTable(
  "receipt_file",
  {
    id: id(),
    receiptId: receiptId(),
    position: integer("position").notNull().default(0),
    kind: text("kind").$type<ReceiptFileKind>().notNull(),
    originalKey: text("original_key").notNull().unique(),
    readableKey: text("readable_key"),
    thumbnailKey: text("thumbnail_key"),
    mediaType: text("media_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    pages: integer("pages"),
    sha256: text("sha256").notNull(),
    oldId: oldId(),
    createdAt: createdAt(),
  },
  (t) => [index("receipt_file_receipt_idx").on(t.receiptId), index("receipt_file_sha256_idx").on(t.sha256), check("receipt_file_kind_allowed", sql`${t.kind} in (${listOf(receiptFileKinds)})`)],
);

/** One reading of a receipt by the model. What it answered is not kept. */
export const receiptReading = pgTable(
  "receipt_reading",
  {
    id: id(),
    receiptId: receiptId(),
    model: text("model").notNull(),
    errorCode: text("error_code"),
    attempts: integer("attempts").notNull().default(1),
    durationMs: integer("duration_ms"),
    createdAt: createdAt(),
  },
  (t) => [index("receipt_reading_receipt_idx").on(t.receiptId)],
);

/** What was suggested and what the person chose, so suggestions learn from their own choices. */
export const receiptAccountChoice = pgTable(
  "receipt_account_choice",
  {
    id: id(),
    ownerId: owner(),
    receiptId: uuid("receipt_id").references(() => receipt.id, { onDelete: "set null" }),
    vendorNormalized: text("vendor_normalized").notNull(),
    suggestedAccountId: uuid("suggested_account_id").references(() => receiptAccount.id),
    chosenAccountId: uuid("chosen_account_id")
      .notNull()
      .references(() => receiptAccount.id),
    createdAt: createdAt(),
  },
  (t) => [index("receipt_account_choice_owner_vendor_idx").on(t.ownerId, t.vendorNormalized)],
);
