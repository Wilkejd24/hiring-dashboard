// The tables for calendar connections and scheduling settings.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import type { SchedulingWorkingHours } from "../scheduling-settings";

/**
 * Epic 14, story 14.1: the one Google Calendar connection (E14-REQ-01..05).
 * Church configuration, not applicant data: never purged with an application and
 * never in a candidate or system export. At most one row (`singleton` is unique
 * and always true). The refresh token is stored only as AES-256-GCM ciphertext
 * (`IV || ciphertext+tag`, `data/platform/secret-box.ts`) with this row's id as
 * the additional data; access tokens are never stored (INV-10, D14-4).
 */
export const calendarConnection = pgTable(
  "calendar_connection",
  {
    id: uuid("id").primaryKey(),
    singleton: boolean("singleton").notNull().default(true),
    provider: text("provider").notNull(),
    googleEmail: text("google_email").notNull(),
    scopes: text("scopes").notNull(),
    refreshTokenSealed: bytea("refresh_token_sealed").notNull(),
    keyVersion: smallint("key_version").notNull().default(1),
    status: text("status").$type<"connected" | "reconnect_needed">().notNull(),
    reconnectNeededAt: utc("reconnect_needed_at"),
    connectedBy: uuid("connected_by")
      .notNull()
      .references(() => user.id),
    connectedAt: utc("connected_at").notNull(),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("calendar_connection_singleton_key").on(t.singleton),
    check("calendar_connection_singleton_true", sql`${t.singleton}`),
    check("calendar_connection_provider_google", sql`${t.provider} = 'google'`),
    check("calendar_connection_email_length", sql`char_length(${t.googleEmail}) between 1 and 254`),
    check("calendar_connection_status_known", sql`${t.status} in ('connected', 'reconnect_needed')`),
    check("calendar_connection_reconnect_time", sql`(${t.status} = 'reconnect_needed') = (${t.reconnectNeededAt} is not null)`),
  ],
);

/**
 * Epic 15, story 15.1 (E15-REQ-02): a staff member's own calendar, connected only
 * when the church connection can't read it. Free/busy permission only. The refresh
 * token is sealed as `calendar_connection`'s is, bound to the user id.
 */
export const staffCalendarConnection = pgTable(
  "staff_calendar_connection",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id),
    googleEmail: text("google_email").notNull(),
    refreshTokenSealed: bytea("refresh_token_sealed").notNull(),
    status: text("status").$type<"connected" | "reconnect_needed">().notNull(),
    connectedAt: utc("connected_at").notNull(),
  },
  (t) => [
    check("staff_calendar_connection_email_length", sql`char_length(${t.googleEmail}) between 1 and 254`),
    check("staff_calendar_connection_status_known", sql`${t.status} in ('connected', 'reconnect_needed')`),
  ],
);

/**
 * Epic 14, story 14.1 (E14-REQ-06): the scheduling settings, at most one row
 * (id is always 1). A missing row reads as the defaults
 * (`readSchedulingSettingsTx`). Church configuration, not applicant data.
 */
export const schedulingSettings = pgTable(
  "scheduling_settings",
  {
    id: smallint("id").primaryKey().default(1),
    workingHours: jsonb("working_hours").$type<SchedulingWorkingHours>().notNull(),
    lengthMinutes: integer("length_minutes").notNull().default(60),
    bufferMinutes: integer("buffer_minutes").notNull().default(15),
    minNoticeHours: integer("min_notice_hours").notNull().default(24),
    lookaheadDays: integer("lookahead_days").notNull().default(14),
    slotStepMinutes: integer("slot_step_minutes").notNull().default(30),
    /** Story 14.2: the interview types (name, length, where). Null reads as the three starter types. */
    interviewTypes: jsonb("interview_types").$type<unknown[]>(),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("scheduling_settings_single_row", sql`${t.id} = 1`),
    check("scheduling_settings_length_range", sql`${t.lengthMinutes} between 15 and 240`),
    check("scheduling_settings_buffer_range", sql`${t.bufferMinutes} between 0 and 120`),
    check("scheduling_settings_notice_range", sql`${t.minNoticeHours} between 0 and 336`),
    check("scheduling_settings_lookahead_range", sql`${t.lookaheadDays} between 1 and 60`),
    check("scheduling_settings_step_known", sql`${t.slotStepMinutes} in (15, 30, 60)`),
  ],
);
