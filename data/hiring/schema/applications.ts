// The tables for an application: the application, its documents, intake attempts and the applicant's link.

import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { document, person, user } from "@/data/core/schema";
import { applicationOrigins, applicationOutcomes, applicationRatings } from "../model";
import { role, roleSetupVersion } from "./roles";

export const applicationOrigin = pgEnum("application_origin", applicationOrigins);
export const applicationOutcome = pgEnum("application_outcome", applicationOutcomes);
export const applicationRating = pgEnum("application_rating", applicationRatings);

/** One person's application for one role (E02-REQ-10..13, AD-14, AD-21). */
export const application = pgTable(
  "application",
  {
    id: uuid("id").primaryKey(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => role.id),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id),
    setupVersionId: uuid("setup_version_id")
      .notNull()
      .references(() => roleSetupVersion.id),
    stageId: uuid("stage_id").notNull(),
    origin: applicationOrigin("origin").notNull(),
    source: text("source"),
    outcome: applicationOutcome("outcome"),
    outcomeReason: text("outcome_reason"),
    decidedAt: utc("decided_at"),
    /** Declined, and chosen to be sent nothing: when and by whom. Counts only from `decided_at` on (`data/comms/no-message.ts`). */
    noMessageAt: utc("no_message_at"),
    noMessageBy: uuid("no_message_by").references(() => user.id),
    rating: applicationRating("rating"),
    /** Story 9.1 (E09-REQ-02): when and by which staff user the profile was first opened; null until then. Set once. */
    firstOpenedAt: utc("first_opened_at"),
    firstOpenedBy: uuid("first_opened_by").references(() => user.id),
    /**
     * Story 15.1: the mailing address the applicant gave on the application form (US; all null for a candidate
     * staff added or imported). Applicant data: purged with the application; never in history, audit, logs or search.
     */
    /** Story 15.1: the phone given on this application (the person's own phone is never changed by the public form). */
    contactPhone: text("contact_phone"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    addressCity: text("address_city"),
    addressState: text("address_state"),
    addressPostalCode: text("address_postal_code"),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("application_role_person_unique").on(t.roleId, t.personId),
    // Story 3.3 (T18): the target of share_link_application's (application_id, role_id) foreign key.
    unique("application_id_role_unique").on(t.id, t.roleId),
    check(
      "application_outcome_reason_with_outcome",
      sql`(${t.outcome} is null) = (${t.outcomeReason} is null)`,
    ),
    check("application_decided_at_with_outcome", sql`(${t.outcome} is null) = (${t.decidedAt} is null)`),
    check("application_no_message_at_with_by", sql`(${t.noMessageAt} is null) = (${t.noMessageBy} is null)`),
    index("application_person_id_idx").on(t.personId),
    index("application_decided_at_idx").on(t.decidedAt),
  ],
);

/**
 * Links a Core document to one application (story 2.2). A document belongs to
 * exactly one application; removal is on `document.removed_at`.
 */
export const applicationDocument = pgTable(
  "application_document",
  {
    documentId: uuid("document_id")
      .primaryKey()
      .references(() => document.id),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
  },
  (t) => [index("application_document_application_id_idx").on(t.applicationId)],
);

/** What an intake attempt counted against (AD-E4-4). */
export const intakeAttemptKinds = ["apply", "link_again", "refused", "share_link_miss", "share_link_name", "share_link_open", "sign_in_email", "sign_in_address"] as const;
export type IntakeAttemptKind = (typeof intakeAttemptKinds)[number];

/**
 * One counted public intake attempt, for the rate limits (E04-REQ-13,
 * AD-E4-4), one unknown share link token from an address (kind
 * `share_link_miss`, story 3.3, AD-28 as amended 2026-12-15), or one refused request (kind `refused`, keyed by the address), so
 * refusals recorded in the audit log are capped per address; a sign-in link request is counted per email asked for
 * and per address (`sign_in_email`, `sign_in_address`, data/identity/sign-in-limit.ts). `key_hash` is an HMAC of the network address or of the email
 * and role: no address or email is stored in clear. Rows older than 2 days
 * are deleted by the cron tick. Holds no applicant data.
 */
export const intakeAttempt = pgTable(
  "intake_attempt",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").$type<IntakeAttemptKind>().notNull(),
    keyHash: text("key_hash").notNull(),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("intake_attempt_kind_key_created_idx").on(t.kind, t.keyHash, t.createdAt),
    index("intake_attempt_created_idx").on(t.createdAt),
    check("intake_attempt_kind_allowed", sql`${t.kind} in ('apply', 'link_again', 'refused', 'share_link_miss', 'share_link_name', 'share_link_open', 'sign_in_email', 'sign_in_address')`),
  ],
);

/**
 * An applicant's personal link (E04-REQ-17..19, AD-E4-2, story 4.2). Only the
 * token's SHA-256 (hex) is kept; the token itself is never stored. Issuing a
 * link ("Email me my link again", a repeat application) ends no other link, so
 * someone who only knows the email cannot cut the applicant off; several
 * unopened links may coexist. Opening one sets `replaced_at` on every other
 * link of its application. Applicant data (E06 purges it with the application).
 */
export const applicantLink = pgTable(
  "applicant_link",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    tokenHash: text("token_hash").notNull(),
    createdAt: utc("created_at").notNull().defaultNow(),
    replacedAt: utc("replaced_at"),
  },
  (t) => [
    uniqueIndex("applicant_link_token_hash_idx").on(t.tokenHash),
    index("applicant_link_application_id_idx").on(t.applicationId),
  ],
);
