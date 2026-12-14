import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { document, person, user } from "@/src/core/schema";
import {
  applicationOrigins,
  applicationOutcomes,
  applicationRatings,
  historyKinds,
  roleStatuses,
} from "./model";
import type { SetupDefinition } from "./setup-definition";

// The Hiring module's tables (arch-epic, story 2.1). IDs are UUID v7 generated
// in the app; times are stored in UTC. Everything here except `role` and
// `role_setup_version` is applicant data that E06 purges.

const utc = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const roleStatus = pgEnum("role_status", roleStatuses);
export const applicationOrigin = pgEnum("application_origin", applicationOrigins);
export const applicationOutcome = pgEnum("application_outcome", applicationOutcomes);
export const applicationRating = pgEnum("application_rating", applicationRatings);
export const applicationHistoryKind = pgEnum("application_history_kind", historyKinds);

/** A job position (E02-REQ-01..03). `attachment_count` is entered at Filled or Closed (E02-REQ-41). */
export const role = pgTable(
  "role",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    ministerial: boolean("ministerial").notNull().default(false),
    worksWithMinors: boolean("works_with_minors").notNull().default(false),
    status: roleStatus("status").notNull().default("draft"),
    attachmentCount: integer("attachment_count"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "role_attachment_count_when_ended",
      sql`${t.status} not in ('filled', 'closed') or ${t.attachmentCount} is not null`,
    ),
    check("role_attachment_count_not_negative", sql`${t.attachmentCount} is null or ${t.attachmentCount} >= 0`),
  ],
);

/**
 * A role's stages, one row per version (AD-5, AD-13). `definition` is one
 * `setupDefinitionSchema` value. Version 1 is unlocked while the role is Draft;
 * every later version is inserted locked. At most one unlocked version per role.
 */
export const roleSetupVersion = pgTable(
  "role_setup_version",
  {
    id: uuid("id").primaryKey(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => role.id),
    version: integer("version").notNull(),
    definition: jsonb("definition").$type<SetupDefinition>().notNull(),
    lockedAt: utc("locked_at"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("role_setup_version_role_version_unique").on(t.roleId, t.version),
    uniqueIndex("role_setup_version_one_unlocked_idx").on(t.roleId).where(sql`${t.lockedAt} is null`),
    check("role_setup_version_positive", sql`${t.version} >= 1`),
  ],
);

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
    rating: applicationRating("rating"),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("application_role_person_unique").on(t.roleId, t.personId),
    check(
      "application_outcome_reason_with_outcome",
      sql`(${t.outcome} is null) = (${t.outcomeReason} is null)`,
    ),
    check("application_decided_at_with_outcome", sql`(${t.outcome} is null) = (${t.decidedAt} is null)`),
    index("application_person_id_idx").on(t.personId),
    index("application_decided_at_idx").on(t.decidedAt),
  ],
);

/** The profile history (AD-15): written only by `appendHistoryTx`, in the same transaction as the change. */
export const applicationHistory = pgTable(
  "application_history",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    occurredAt: utc("occurred_at").notNull().defaultNow(),
    actorUserId: uuid("actor_user_id").references(() => user.id),
    kind: applicationHistoryKind("kind").notNull(),
    fromValue: text("from_value"),
    toValue: text("to_value"),
    reason: text("reason"),
    subjectId: uuid("subject_id"),
  },
  (t) => [index("application_history_application_occurred_idx").on(t.applicationId, t.occurredAt)],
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
