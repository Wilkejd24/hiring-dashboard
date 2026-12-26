// The tables for the church's Planning Center connection and the copy of its events (story 22.9).

import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";
import { communicationRequest } from "./schema";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * Story 22.9: the church's own Planning Center key, one row (id 1), sealed (data/platform/secret-box.ts). It is never
 * shown again once saved. No row: not connected.
 */
export const planningCenterConnection = pgTable(
  "planning_center_connection",
  {
    id: smallint("id").primaryKey().default(1),
    sealed: bytea("sealed").notNull(),
    connectedBy: uuid("connected_by")
      .notNull()
      .references(() => user.id),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull(),
    /** When its events were last asked for, whether or not that worked. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    /** When they were last read: how old the copy is. */
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
    /** Planning Center no longer accepts the key. */
    refused: boolean("refused").notNull().default(false),
  },
  (t) => [check("planning_center_connection_one_row", sql`${t.id} = 1`)],
);

/**
 * Story 22.9: a copy of the events in Planning Center, one row an event however often it meets. `onDate` is the first
 * day it was seen with, so a course does not come up again each week. Only ever read from there; nothing is sent back.
 */
export const planningCenterEvent = pgTable(
  "planning_center_event",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    onDate: date("on_date").notNull(),
    time: text("time").notNull().default(""),
    place: text("place").notNull().default(""),
    /** Published, and not something that comes round every week or month. */
    listed: boolean("listed").notNull(),
    /** Someone said it needs no plan. */
    skippedAt: timestamp("skipped_at", { withTimezone: true }),
    /** What was asked for it. A request taken back leaves it without a plan again. */
    requestId: uuid("request_id").references(() => communicationRequest.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("planning_center_event_date_idx").on(t.onDate), index("planning_center_event_request_idx").on(t.requestId)],
);
