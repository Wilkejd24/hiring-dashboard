// The tables for interviews, their times, interviewers, templates and scorecards.

import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { application } from "./applications";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): an interview on an application. Applicant
 * data: purged with the application and exported with the candidate (INV-7).
 * `via` says who sent the invites: `google` (the event is on the connected
 * calendar; Google invites everyone) or `ics` (the app emailed `.ics` files).
 * `offered` is used from story 14.5. Times are UTC; church time is shown (D14-9).
 */
export const interview = pgTable(
  "interview",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    title: text("title").notNull(),
    /** The interview type's name when it was booked (a snapshot: later edits to the type list don't change it). Null for none. */
    typeName: text("type_name"),
    status: text("status").$type<"scheduled" | "offered" | "requested" | "cancelled">().notNull(),
    startsAt: utc("starts_at"),
    lengthMinutes: integer("length_minutes").notNull(),
    placeKind: text("place_kind").$type<"meet" | "in_person" | "phone" | "video">().notNull(),
    place: text("place"),
    meetUrl: text("meet_url"),
    note: text("note"),
    /** Epic 16 story 6: staff-only notes for the interviewers; never in anything a candidate gets. */
    interviewerNote: text("interviewer_note"),
    /** Epic 16 story 5: this interview's own list (from a template, or fixed by the first scorecard); null uses the role's. */
    scorecardItems: text("scorecard_items").array(),
    via: text("via").$type<"google" | "ics">(),
    googleEventId: text("google_event_id"),
    icalUid: text("ical_uid"),
    sequence: integer("sequence").notNull().default(0),
    scheduledBy: uuid("scheduled_by")
      .notNull()
      .references(() => user.id),
    calendarOwnerId: uuid("calendar_owner_id").references(() => user.id),
    cancelledAt: utc("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => user.id),
    cancelNote: text("cancel_note"),
    /** Stories 14.3 and 14.4: what a check of the Google event found. */
    googleChange: text("google_change").$type<"moved" | "cancelled">(),
    googleChangeAt: utc("google_change_at"),
    googleChangeDismissedAt: utc("google_change_dismissed_at"),
    googleCheckedAt: utc("google_checked_at"),
    /**
     * Story 14.5: an offered interview. `offerMode` `open` shows every free time from the calendar over
     * `windowDays`; `slots` shows only the hand-picked `interview_slot` rows. `noneWork*`: the candidate
     * said no time works. `fallback*`: a pick was booked by `.ics` because Google failed.
     */
    /** Story 14.5: `requested`: the candidate asked for `requestedStartsAt` and staff have not confirmed yet (nothing is booked). */
    requestedStartsAt: utc("requested_starts_at"),
    requestedAt: utc("requested_at"),
    /** Story 15.2: the candidate's second choice, held with the first while the request is pending. */
    backupStartsAt: utc("backup_starts_at"),
    /** Story 15.3: when an interviewer said the first choice doesn't work, so the backup is being asked about. */
    firstDeclinedAt: utc("first_declined_at"),
    /** Story 15.3: times an interviewer said don't work; never offered to this candidate again for this interview. */
    declinedStarts: utc("declined_starts").array(),
    offerMode: text("offer_mode").$type<"open" | "slots">(),
    windowDays: integer("window_days"),
    offeredAt: utc("offered_at"),
    noneWorkAt: utc("none_work_at"),
    noneWorkNote: text("none_work_note"),
    fallbackAt: utc("fallback_at"),
    fallbackDismissedAt: utc("fallback_dismissed_at"),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("interview_application_idx").on(t.applicationId, t.startsAt),
    index("interview_scheduled_idx").on(t.startsAt).where(sql`${t.status} = 'scheduled'`),
    index("interview_scheduled_google_idx").on(t.startsAt).where(sql`${t.status} = 'scheduled' and ${t.via} = 'google'`),
    check("interview_title_length", sql`char_length(${t.title}) between 1 and 120`),
    check("interview_type_name_length", sql`${t.typeName} is null or char_length(${t.typeName}) between 1 and 60`),
    check("interview_status_known", sql`${t.status} in ('scheduled', 'offered', 'requested', 'cancelled')`),
    check("interview_requested_fields", sql`${t.status} <> 'requested' or (${t.requestedStartsAt} is not null and ${t.requestedAt} is not null)`),
    check("interview_scheduled_starts", sql`${t.status} <> 'scheduled' or ${t.startsAt} is not null`),
    check("interview_length_range", sql`${t.lengthMinutes} between 1 and 1440`),
    check("interview_place_kind_known", sql`${t.placeKind} in ('meet', 'in_person', 'phone', 'video')`),
    check("interview_place_length", sql`${t.place} is null or char_length(${t.place}) <= 500`),
    check("interview_place_given", sql`${t.placeKind} = 'meet' or ${t.place} is not null`),
    check("interview_note_length", sql`${t.note} is null or char_length(${t.note}) <= 1000`),
    check("interview_via_known", sql`${t.via} is null or ${t.via} in ('google', 'ics')`),
    check("interview_scheduled_via", sql`${t.status} <> 'scheduled' or ${t.via} is not null`),
    check("interview_google_event_via", sql`${t.via} = 'google' or ${t.googleEventId} is null`),
    check("interview_sequence_range", sql`${t.sequence} >= 0`),
    check("interview_cancel_note_length", sql`${t.cancelNote} is null or char_length(${t.cancelNote}) <= 1000`),
    check("interview_cancelled_at", sql`(${t.status} = 'cancelled') = (${t.cancelledAt} is not null)`),
    check("interview_google_change_known", sql`${t.googleChange} is null or ${t.googleChange} in ('moved', 'cancelled')`),
    check("interview_offered_at", sql`${t.status} <> 'offered' or ${t.offeredAt} is not null`),
    check("interview_offer_mode_known", sql`${t.offerMode} is null or ${t.offerMode} in ('open', 'slots')`),
    check("interview_offered_mode", sql`${t.status} <> 'offered' or ${t.offerMode} is not null`),
    check("interview_window_days_range", sql`${t.windowDays} is null or ${t.windowDays} between 1 and 60`),
    check("interview_none_work_note_length", sql`${t.noneWorkNote} is null or char_length(${t.noneWorkNote}) <= 500`),
    check("interview_none_work_note_at", sql`${t.noneWorkNote} is null or ${t.noneWorkAt} is not null`),
  ],
);

/**
 * Story 14.5: a time the hiring manager hand-picked for an offered interview ("Only these times").
 * Nothing is held on any calendar (D14-6). Applicant data: purged and exported with the application.
 */
export const interviewSlot = pgTable(
  "interview_slot",
  {
    id: uuid("id").primaryKey(),
    interviewId: uuid("interview_id")
      .notNull()
      .references(() => interview.id),
    startsAt: utc("starts_at").notNull(),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [unique("interview_slot_time_unique").on(t.interviewId, t.startsAt)],
);

/** The staff who interview (E14-REQ-11): app users only, no outside guests. */
export const interviewInterviewer = pgTable(
  "interview_interviewer",
  {
    interviewId: uuid("interview_id")
      .notNull()
      .references(() => interview.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    /** Story 15.3: this interviewer's answer. It counts only while `answeredRequest` equals the interview's `requestedAt`. */
    answer: text("answer").$type<"confirmed" | "declined">(),
    answeredAt: utc("answered_at"),
    answeredRequest: utc("answered_request"),
    /** Who recorded it: the interviewer, or a scheduler on their behalf. */
    answeredBy: uuid("answered_by").references(() => user.id),
  },
  (t) => [primaryKey({ columns: [t.interviewId, t.userId] }), index("interview_interviewer_user_idx").on(t.userId)],
);

/** Epic 16 story 6: a named interview setup, kept in Settings, that a new interview can start from. */
export const interviewTemplate = pgTable(
  "interview_template",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    typeId: text("type_id").notNull(),
    lengthMinutes: integer("length_minutes").notNull(),
    /** The phone number, video link or address for its type; null leaves the usual default. */
    place: text("place"),
    interviewerNote: text("interviewer_note"),
    /** Epic 16 story 5: things to rate; empty uses the role's list. */
    scorecardItems: text("scorecard_items").array().notNull().default(sql`'{}'::text[]`),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("interview_template_name_lower_idx").on(sql`lower(${t.name})`),
    check("interview_template_name_length", sql`char_length(${t.name}) between 1 and 60`),
    check("interview_template_type", sql`${t.typeId} in ('phone', 'video', 'in_person')`),
    check("interview_template_length", sql`${t.lengthMinutes} in (30, 60, 90)`),
  ],
);

export const interviewTemplateInterviewer = pgTable(
  "interview_template_interviewer",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => interviewTemplate.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
  },
  (t) => [primaryKey({ columns: [t.templateId, t.userId] })],
);

/** Epic 16 story 5: one interviewer's scorecard for one interview. Applicant data, staff only. */
export const interviewScorecard = pgTable(
  "interview_scorecard",
  {
    interviewId: uuid("interview_id")
      .notNull()
      .references(() => interview.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    recommendation: text("recommendation").$type<"strong_yes" | "yes" | "unsure" | "no">().notNull(),
    ratings: jsonb("ratings").$type<{ item: string; rating: number | null }[]>().notNull(),
    comment: text("comment"),
    submittedAt: utc("submitted_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.interviewId, t.userId] }),
    index("interview_scorecard_application_idx").on(t.applicationId),
    index("interview_scorecard_user_idx").on(t.userId),
    check("interview_scorecard_recommendation", sql`${t.recommendation} in ('strong_yes', 'yes', 'unsure', 'no')`),
    check("interview_scorecard_comment_length", sql`${t.comment} is null or char_length(${t.comment}) <= 2000`),
  ],
);
