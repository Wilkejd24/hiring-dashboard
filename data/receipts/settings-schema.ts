/** The receipt module's settings, and what it keeps about a person. */

import { sql } from "drizzle-orm";
import { check, doublePrecision, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { user } from "../core/schema";
import { RATE_CHECK_MONTHS, receiptsOpenTo, type ReceiptsOpenTo } from "./model";
import { day, listOf, updatedAt } from "./schema-columns";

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
