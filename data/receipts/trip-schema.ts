/** Mileage trips, and the usual ones a person saves. */

import { sql } from "drizzle-orm";
import { boolean, check, doublePrecision, index, integer, pgTable, text, unique } from "drizzle-orm/pg-core";
import { tripStates, type TripState } from "./model";
import { utc } from "../core/column-types";
import { createdAt, day, id, listOf, oldId, owner, updatedAt } from "./schema-columns";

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
