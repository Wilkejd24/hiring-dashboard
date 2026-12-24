import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "../core/schema";
import {
  handInStates,
  paidByValues,
  RATE_CHECK_MONTHS,
  readingStates,
  receiptFileKinds,
  receiptsOpenTo,
  receiptStates,
  tripStates,
  type HandInState,
  type PaidBy,
  type ReadingState,
  type ReceiptFileKind,
  type ReceiptsOpenTo,
  type ReceiptState,
  type TripState,
} from "./model";

/**
 * Receipts and mileage (epic 21). All of the module's tables are made here, by migration 0077, so that the later
 * stories need no other. Amounts are whole cents, miles whole hundredths, rates whole ten-thousandths of a dollar.
 * Times are UTC; church days are `date`. These are financial records: no reference to a person cascades, and nothing
 * here refers to an applicant. `old_id` is the record's id in the old receipt app, for the move (story 21.6).
 */

const utc = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const day = (name: string) => date(name, { mode: "string" });
const listOf = (values: readonly (string | number)[]) => sql.raw(values.map((v) => (typeof v === "number" ? v : `'${v}'`)).join(", "));
const createdAt = () => utc("created_at").notNull().defaultNow();
const updatedAt = () => utc("updated_at").notNull().defaultNow();
const id = () => uuid("id").primaryKey();
const owner = () => uuid("owner_id").notNull().references(() => user.id);
const oldId = () => text("old_id").unique();

/** One row (id 1), written the first time a setting is saved. With no row the module is open to nobody. */
export const receiptSettings = pgTable(
  "receipt_settings",
  {
    id: integer("id").primaryKey(),
    openTo: text("open_to").$type<ReceiptsOpenTo>().notNull().default("nobody"),
    churchLabel: text("church_label"),
    churchLat: doublePrecision("church_lat"),
    churchLon: doublePrecision("church_lon"),
    /** Story 21.11: where everyone's reports are emailed until they choose their own. Null when not set. */
    reportEmails: text("report_emails").array(),
    /** The church day someone last confirmed the mileage rate against the IRS. */
    rateCheckedOn: day("rate_checked_on"),
    rateCheckMonths: integer("rate_check_months").notNull().default(1),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("receipt_settings_single", sql`${t.id} = 1`),
    check("receipt_settings_report_emails_count", sql`cardinality(${t.reportEmails}) between 1 and 5`),
    check("receipt_settings_open_to_allowed", sql`${t.openTo} in (${listOf(receiptsOpenTo)})`),
    check("receipt_settings_check_months_allowed", sql`${t.rateCheckMonths} in (${listOf(RATE_CHECK_MONTHS)})`),
  ],
);

/** A year that has a chart of accounts, so that an empty one can be started. */
export const receiptChartYear = pgTable(
  "receipt_chart_year",
  { year: integer("year").primaryKey(), createdAt: createdAt() },
  (t) => [check("receipt_chart_year_range", sql`${t.year} between 2000 and 2100`)],
);

/** An account in one year's chart. Never deleted, only retired, so a receipt filed under it keeps it. */
export const receiptAccount = pgTable(
  "receipt_account",
  {
    id: id(),
    year: integer("year")
      .notNull()
      .references(() => receiptChartYear.year),
    /** Text, not a number: the chart holds values like "5050.1". */
    number: text("number").notNull(),
    name: text("name").notNull(),
    groupName: text("group_name"),
    position: integer("position").notNull().default(0),
    retiredAt: utc("retired_at"),
    oldId: oldId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("receipt_account_year_number").on(t.year, t.number), check("receipt_account_number_shape", sql`${t.number} ~ '^[0-9]+([.][0-9]+)?$'`)],
);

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

/** Where a trip starts and ends: a label, and a point when the place was picked from a search. */
const places = () => ({
  fromLabel: text("from_label"),
  fromLat: doublePrecision("from_lat"),
  fromLon: doublePrecision("from_lon"),
  toLabel: text("to_label"),
  toLat: doublePrecision("to_lat"),
  toLon: doublePrecision("to_lon"),
});

export const receiptTrip = pgTable(
  "receipt_trip",
  {
    id: id(),
    ownerId: owner(),
    date: day("date").notNull(),
    /** One way; a round trip counts twice. */
    miles: integer("miles_hundredths").notNull(),
    roundTrip: boolean("round_trip").notNull().default(false),
    purpose: text("purpose").notNull().default(""),
    ...places(),
    state: text("state").$type<TripState>().notNull().default("to_hand_in"),
    handedInAt: utc("handed_in_at"),
    finishedAt: utc("finished_at"),
    exportedAt: utc("exported_at"),
    oldId: oldId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("receipt_trip_id_owner").on(t.id, t.ownerId),
    index("receipt_trip_owner_date_idx").on(t.ownerId, t.date),
    check("receipt_trip_miles_positive", sql`${t.miles} > 0`),
    check("receipt_trip_state_allowed", sql`${t.state} in (${listOf(tripStates)})`),
  ],
);

export const receiptUsualTrip = pgTable(
  "receipt_usual_trip",
  {
    id: id(),
    ownerId: owner(),
    label: text("label").notNull(),
    miles: integer("miles_hundredths").notNull(),
    roundTrip: boolean("round_trip").notNull().default(false),
    purpose: text("purpose").notNull().default(""),
    ...places(),
    oldId: oldId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("receipt_usual_trip_owner_idx").on(t.ownerId), check("receipt_usual_trip_miles_positive", sql`${t.miles} > 0`)],
);

/**
 * Dollars a mile, by date range. Ranges never overlap: the exclusion constraint `receipt_mileage_rate_no_overlap`
 * is added by hand in migration 0077, since drizzle cannot declare one.
 */
export const receiptMileageRate = pgTable(
  "receipt_mileage_rate",
  {
    id: id(),
    startsOn: day("starts_on").notNull(),
    /** Null: no end. */
    endsOn: day("ends_on"),
    rate: integer("rate_ten_thousandths").notNull(),
    oldId: oldId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("receipt_mileage_rate_range", sql`${t.rate} > 0 and ${t.rate} < 100000`),
    check("receipt_mileage_rate_dates", sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
  ],
);

export const receiptHandIn = pgTable(
  "receipt_hand_in",
  {
    id: id(),
    ownerId: owner(),
    handedInAt: utc("handed_in_at").notNull().defaultNow(),
    state: text("state").$type<HandInState>().notNull().default("open"),
    finishedBy: uuid("finished_by").references(() => user.id),
    finishedAt: utc("finished_at"),
    /** Story 19.9: who handed it in for the owner, after the owner left. Null when the owner did it. */
    handedInBy: uuid("handed_in_by").references(() => user.id),
    /** Story 21.11: when its PDF was emailed to the office. Null when it was not. */
    emailedAt: utc("emailed_at"),
  },
  (t) => [
    unique("receipt_hand_in_id_owner").on(t.id, t.ownerId),
    index("receipt_hand_in_owner_idx").on(t.ownerId),
    index("receipt_hand_in_state_idx").on(t.state),
    check("receipt_hand_in_state_allowed", sql`${t.state} in (${listOf(handInStates)})`),
    check("receipt_hand_in_finished_together", sql`(${t.state} = 'finished') = (${t.finishedAt} is not null) and (${t.finishedBy} is null or ${t.finishedAt} is not null)`),
  ],
);

/**
 * What a hand-in holds: one receipt or one trip a row. `released_at` is set when the hand-in lets go of it (sent back,
 * or taken back), so a receipt or trip is held by at most one hand-in at a time. The owner is repeated here so the
 * database itself refuses another person's receipt or trip.
 */
export const receiptHandInItem = pgTable(
  "receipt_hand_in_item",
  {
    handInId: uuid("hand_in_id").notNull(),
    ownerId: owner(),
    receiptId: uuid("receipt_id"),
    tripId: uuid("trip_id"),
    releasedAt: utc("released_at"),
    sentBackAt: utc("sent_back_at"),
    sentBackBy: uuid("sent_back_by").references(() => user.id),
    sentBackNote: text("sent_back_note"),
    /** A trip's rate when it was handed in, so a later change to the rates does not change what was claimed. */
    rate: integer("rate_ten_thousandths"),
    id: id(),
  },
  (t) => [
    foreignKey({ name: "receipt_hand_in_item_hand_in_fk", columns: [t.handInId, t.ownerId], foreignColumns: [receiptHandIn.id, receiptHandIn.ownerId] }),
    foreignKey({ name: "receipt_hand_in_item_receipt_fk", columns: [t.receiptId, t.ownerId], foreignColumns: [receipt.id, receipt.ownerId] }),
    foreignKey({ name: "receipt_hand_in_item_trip_fk", columns: [t.tripId, t.ownerId], foreignColumns: [receiptTrip.id, receiptTrip.ownerId] }),
    index("receipt_hand_in_item_hand_in_idx").on(t.handInId),
    uniqueIndex("receipt_hand_in_item_receipt_held").on(t.receiptId).where(sql`${t.releasedAt} is null`),
    uniqueIndex("receipt_hand_in_item_trip_held").on(t.tripId).where(sql`${t.releasedAt} is null`),
    check("receipt_hand_in_item_one_thing", sql`num_nonnulls(${t.receiptId}, ${t.tripId}) = 1`),
    check("receipt_hand_in_item_sent_back", sql`(${t.sentBackAt} is null) = (${t.sentBackBy} is null) and (${t.sentBackAt} is null or ${t.releasedAt} is not null)`),
  ],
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

/** What the module keeps about a person: home, the area to search near, and the role title for suggestions. */
export const receiptPerson = pgTable(
  "receipt_person",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id),
    homeLabel: text("home_label"),
    homeLat: doublePrecision("home_lat"),
    homeLon: doublePrecision("home_lon"),
    areaLabel: text("area_label"),
    areaLat: doublePrecision("area_lat"),
    areaLon: doublePrecision("area_lon"),
    roleTitle: text("role_title").notNull().default(""),
    /** Story 21.11: where this person's reports are emailed. Null follows the church's, also when that changes later. */
    reportEmails: text("report_emails").array(),
    /** Story 21.12: the person's named filters of My receipts. Read through `readSavedFilters`. */
    savedFilters: jsonb("saved_filters"),
    updatedAt: updatedAt(),
  },
  (t) => [check("receipt_person_report_emails_count", sql`cardinality(${t.reportEmails}) between 1 and 5`)],
);
