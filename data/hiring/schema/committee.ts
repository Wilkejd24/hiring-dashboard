// The tables for committee feedback and the committee and consistory votes.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { voteBodies, voteOutcomes } from "../vote-model";
import { application } from "./applications";

export const voteBody = pgEnum("vote_body", voteBodies);
export const voteOutcome = pgEnum("vote_outcome", voteOutcomes);

/**
 * What the personnel committee said about an application (E03-REQ-37..41,
 * story 3.4), entered by staff: the date it was received (a church calendar
 * date), who it came from and the text. Edited in place by the hiring manager
 * or an admin; each edit adds a history entry. Staff only: share links never
 * read it (Q6). Text lives only here, never in history or audit details (AD-30, AD-4).
 */
export const committeeFeedback = pgTable(
  "committee_feedback",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    receivedOn: date("received_on", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    body: text("body").notNull(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => user.id),
    recordedAt: utc("recorded_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("committee_feedback_application_id_idx").on(t.applicationId),
    check("committee_feedback_source_length", sql`char_length(${t.source}) between 1 and 120`),
    check("committee_feedback_body_length", sql`char_length(${t.body}) between 1 and 5000`),
  ],
);

/**
 * The committee and consistory votes (E03-REQ-42..50, AD-29): append-only.
 * Each vote and each correction is a new row; the current vote per body is
 * the newest `recorded_at` (tie: the larger id). A correction carries its
 * reason. The app role may not UPDATE this table (migration 0023); DELETE
 * stays for E06's purge. A vote never changes the application's stage or outcome.
 * A vote recorded on a Hired application has `entered_after_hire` (migration 0025).
 */
export const applicationVote = pgTable(
  "application_vote",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    body: voteBody("body").notNull(),
    outcome: voteOutcome("outcome").notNull(),
    decidedOn: date("decided_on", { mode: "string" }).notNull(),
    note: text("note"),
    correctionReason: text("correction_reason"),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => user.id),
    recordedAt: utc("recorded_at").notNull().defaultNow(),
    /** Recorded while the application was already Hired (shown as "entered after the hire"). Set once at insert. */
    enteredAfterHire: boolean("entered_after_hire").notNull().default(false),
  },
  (t) => [
    index("application_vote_application_body_recorded_idx").on(t.applicationId, t.body, t.recordedAt),
    check(
      "application_vote_outcome_for_body",
      sql`(${t.body} = 'committee' and ${t.outcome} in ('recommended', 'declined')) or (${t.body} = 'consistory' and ${t.outcome} in ('approved', 'declined'))`,
    ),
    check("application_vote_note_length", sql`${t.note} is null or char_length(${t.note}) <= 2000`),
    check(
      "application_vote_correction_reason_length",
      sql`${t.correctionReason} is null or char_length(${t.correctionReason}) between 1 and 500`,
    ),
  ],
);
