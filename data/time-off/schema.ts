import { sql } from "drizzle-orm";
import { check, date, index, pgTable, smallint, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";
import type { Part, State } from "./model";

/**
 * Time off (epic 24, migration 0091), with what stories 24.3 and 24.4 need. People are referenced without cascade. A
 * note and a reason are personal: never in a log line, a search or an email.
 */

/** One row (id 1), written when an admin has chosen the approver. With no row staff see nothing of time off. */
export const timeOffSettings = pgTable(
  "time_off_settings",
  {
    id: smallint("id").primaryKey().default(1),
    approverId: uuid("approver_id").notNull().references(() => user.id),
    /** Not read and saved empty since story 24.5. Dropped by a later migration: the version before still reads it while a release goes out. */
    backupId: uuid("backup_id").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("time_off_settings_one_row", sql`${t.id} = 1`)],
);

export const timeOff = pgTable(
  "time_off",
  {
    id: uuid("id").primaryKey(),
    personId: uuid("person_id").notNull().references(() => user.id),
    firstDay: date("first_day", { mode: "string" }).notNull(),
    lastDay: date("last_day", { mode: "string" }).notNull(),
    part: text("part").$type<Part>().notNull().default("all"),
    note: text("note").notNull().default(""),
    state: text("state").$type<State>().notNull().default("asked"),
    /** Kept on each request, so that people can have different approvers one day. Null: added, not asked for. */
    askedOf: uuid("asked_of").references(() => user.id),
    answeredBy: uuid("answered_by").references(() => user.id),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    /** The line with a no. */
    reason: text("reason").notNull().default(""),
    answerSeenAt: timestamp("answer_seen_at", { withTimezone: true }),
    /** The answer the person was last emailed about, so the same one after an Undo is not emailed twice. */
    emailedState: text("emailed_state").$type<State>(),
    /** Who added it for them (story 24.4). */
    addedBy: uuid("added_by").references(() => user.id),
    /** The time off this would replace after a yes (story 24.4). */
    replaces: uuid("replaces").references((): AnyPgColumn => timeOff.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("time_off_person_idx").on(t.personId, t.lastDay),
    index("time_off_last_day_idx").on(t.lastDay),
    check("time_off_days_in_order", sql`${t.lastDay} >= ${t.firstDay}`),
    check("time_off_part_allowed", sql`${t.part} in ('all', 'morning', 'afternoon')`),
    check("time_off_part_of_one_day", sql`${t.part} = 'all' or ${t.firstDay} = ${t.lastDay}`),
    check("time_off_state_allowed", sql`${t.state} in ('asked', 'yes', 'no', 'cancelled')`),
    check("time_off_no_has_reason", sql`${t.state} <> 'no' or ${t.reason} <> ''`),
  ],
);
