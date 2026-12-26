// The tables for legal holds, safeguard checks and the daily purge.

import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { person, user } from "@/data/core/schema";
import { role } from "./roles";
import { application } from "./applications";

/** E06-REQ-10: the longest hold reason kept. */
export const LEGAL_HOLD_REASON_MAX = 1000;

/**
 * A legal hold (story 6.6, E06-REQ-07..09, AD-8): pauses the purge for every
 * application of one candidate (`person_id`) or one role (`role_id`); exactly
 * one is set. The reason lives only here, never in the audit log (AD-4).
 * Released holds keep their row (who and when); E06's purge removes them with
 * their candidate. At most one active hold per candidate and per role.
 */
export const legalHold = pgTable(
  "legal_hold",
  {
    id: uuid("id").primaryKey(),
    personId: uuid("person_id").references(() => person.id),
    roleId: uuid("role_id").references(() => role.id),
    reason: text("reason").notNull(),
    placedBy: uuid("placed_by")
      .notNull()
      .references(() => user.id),
    placedAt: utc("placed_at").notNull().defaultNow(),
    releasedBy: uuid("released_by").references(() => user.id),
    releasedAt: utc("released_at"),
  },
  (t) => [
    check("legal_hold_one_scope", sql`(${t.personId} is null) <> (${t.roleId} is null)`),
    check("legal_hold_reason_length", sql`char_length(${t.reason}) between 1 and ${sql.raw(String(LEGAL_HOLD_REASON_MAX))}`),
    check("legal_hold_released_together", sql`(${t.releasedAt} is null) = (${t.releasedBy} is null)`),
    uniqueIndex("legal_hold_active_person_idx").on(t.personId).where(sql`${t.releasedAt} is null and ${t.personId} is not null`),
    uniqueIndex("legal_hold_active_role_idx").on(t.roleId).where(sql`${t.releasedAt} is null and ${t.roleId} is not null`),
  ],
);

/**
 * One past works-with-minors checklist item of one application: its state, when
 * it was set and who set it. Since 2026-12-22 nothing writes here (the
 * background check is an onboarding task); the rows stay for the history,
 * exports and the purge. Applicant data: purged with the application (E06).
 */
export const safeguardCheck = pgTable(
  "safeguard_check",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    item: text("item").notNull(),
    state: text("state").notNull(),
    setAt: utc("set_at").notNull().defaultNow(),
    setBy: uuid("set_by")
      .notNull()
      .references(() => user.id),
  },
  (t) => [
    primaryKey({ name: "safeguard_check_pk", columns: [t.applicationId, t.item] }),
    check("safeguard_check_item_key", sql`${t.item} ~ '^[a-z_]{1,40}$'`),
    check("safeguard_check_state_key", sql`${t.state} ~ '^[a-z_]{1,40}$'`),
  ],
);

/**
 * A stored file waiting to be deleted (story 6.7, E06-REQ-13, 15a). The purge
 * queues each purged document's key in the same transaction that deletes the
 * row; after commit the job deletes the object through the file store and
 * removes the queue row. A failed delete stays with `attempts` raised and the
 * error's code only, and the next run retries it. Holds no personal data: the
 * key is `documents/<uuid>` (AD-16), enforced by the check.
 */
export const storageDeletion = pgTable(
  "storage_deletion",
  {
    storageKey: text("storage_key").primaryKey(),
    queuedAt: utc("queued_at").notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    lastErrorCode: text("last_error_code"),
  },
  (t) => [
    check("storage_deletion_key_shape", sql`${t.storageKey} ~ '^[a-z]+/[0-9a-f-]{36}$'`),
    check("storage_deletion_attempts_not_negative", sql`${t.attempts} >= 0`),
    check("storage_deletion_error_code_shape", sql`${t.lastErrorCode} is null or ${t.lastErrorCode} ~ '^[A-Za-z0-9_]{1,60}$'`),
  ],
);

/**
 * One run of the daily purge (story 6.7): when, and counts only. The Records
 * page shows the latest. Holds no personal data.
 */
export const purgeRun = pgTable(
  "purge_run",
  {
    id: uuid("id").primaryKey(),
    startedAt: utc("started_at").notNull(),
    finishedAt: utc("finished_at").notNull(),
    applicationsPurged: integer("applications_purged").notNull(),
    applicationsSkipped: integer("applications_skipped").notNull(),
    applicationsFailed: integer("applications_failed").notNull(),
    peoplePurged: integer("people_purged").notNull(),
    documentsPurged: integer("documents_purged").notNull(),
    filesDeleted: integer("files_deleted").notNull(),
    filesPending: integer("files_pending").notNull(),
    applicantLinksPruned: integer("applicant_links_pruned").notNull(),
    shareLinksPurged: integer("share_links_purged").notNull(),
  },
  (t) => [index("purge_run_finished_at_idx").on(t.finishedAt)],
);

/**
 * An application the purge tried and could not delete (story 6.7 review): a
 * new table it does not handle yet, a document another person's application
 * still uses. The purge leaves it alone for `PURGE_RETRY_DAYS` so it cannot
 * fill every batch, then tries again; the row goes with the application.
 * Holds no personal data: an id, a count, a time and an error code.
 */
export const purgeFailure = pgTable(
  "purge_failure",
  {
    // No foreign key on purpose: this is the purge's own bookkeeping, not candidate data (the
    // export guard follows foreign keys). The purge deletes the row with its application.
    applicationId: uuid("application_id").primaryKey(),
    failures: integer("failures").notNull().default(1),
    lastFailedAt: utc("last_failed_at").notNull(),
    lastErrorCode: text("last_error_code"),
  },
  (t) => [
    check("purge_failure_failures_positive", sql`${t.failures} >= 1`),
    check("purge_failure_error_code_shape", sql`${t.lastErrorCode} is null or ${t.lastErrorCode} ~ '^[A-Za-z0-9_]{1,60}$'`),
  ],
);
