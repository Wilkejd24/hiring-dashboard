/** The chart of accounts by year, and the mileage rates. */

import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, unique } from "drizzle-orm/pg-core";
import { utc } from "../core/column-types";
import { createdAt, day, id, oldId, updatedAt } from "./schema-columns";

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
