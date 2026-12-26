/** Hand-ins and what each holds. */

import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "../core/schema";
import { handInStates, type HandInState } from "./model";
import { utc } from "../core/column-types";
import { id, listOf, owner } from "./schema-columns";
import { receipt } from "./receipt-schema";
import { receiptTrip } from "./trip-schema";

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
