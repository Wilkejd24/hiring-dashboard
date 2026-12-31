// The tables for a role: the role, its hiring team, setup versions, job board marks and written posts.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { roleStatuses } from "../model";
import type { SetupDefinition } from "../setup-definition";
import type { PostEdits, WrittenPosts } from "../role-posts-model";

export const roleStatus = pgEnum("role_status", roleStatuses);

/**
 * A job position (E02-REQ-01..03). `attachment_count` is entered at Filled or
 * Closed (E02-REQ-41). The close-out columns record who closed the role, when,
 * and the one reason its open applications were declined with (E02-REQ-49);
 * all four are cleared when a Closed role reopens. The reason is role data,
 * not applicant content.
 */
export const role = pgTable(
  "role",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    /** Unused since 2026-12-22 (the "Ministerial" tick was removed); kept to avoid a migration. */
    ministerial: boolean("ministerial").notNull().default(false),
    worksWithMinors: boolean("works_with_minors").notNull().default(false),
    status: roleStatus("status").notNull().default("draft"),
    attachmentCount: integer("attachment_count"),
    closedAt: utc("closed_at"),
    closedBy: uuid("closed_by").references(() => user.id),
    closeOutReason: text("close_out_reason"),
    closeOutDeclinedCount: integer("close_out_declined_count"),
    /** E04-REQ-01: the role's public description on `/jobs` (plain text, up to 5,000 characters). */
    publicDescription: text("public_description"),
    /** E04-REQ-01: "Take applications online". Listed on `/jobs` only while Open with this on. */
    takesApplications: boolean("takes_applications").notNull().default(false),
    /** E11-REQ-05: optional listing fields shown on the public jobs pages (department, location, employment type). */
    department: text("department"),
    location: text("location"),
    employmentType: text("employment_type"),
    /** The role's card on `/jobs`: one line under the title, and a key from `CARD_PHOTOS` (null: a default). */
    listingHook: text("listing_hook"),
    cardPhoto: text("card_photo"),
    /** E13-REQ-20: last day the role is listed (church date), and an optional USD pay range. */
    applyBy: date("apply_by", { mode: "string" }),
    payMin: numeric("pay_min", { precision: 10, scale: 2, mode: "number" }),
    payMax: numeric("pay_max", { precision: 10, scale: 2, mode: "number" }),
    payUnit: text("pay_unit"),
    /** Where the role's candidate profile file is kept (a web address). `/jobs/<id>/profile` forwards to it, so that link never changes. */
    profileFile: text("profile_file"),
    /** Epic 16 story 2: the role's hiring lead, a staff account. */
    hiringLeadId: uuid("hiring_lead_id").references(() => user.id),
    /** Epic 16 story 2: "Only the hiring lead, team and admins can see this role" (data/access/role-limit.ts). */
    limitedToTeam: boolean("limited_to_team").notNull().default(false),
    /** Epic 16 story 5: what interviewers rate after an interview; empty means no scorecard. */
    scorecardItems: text("scorecard_items").array().notNull().default(sql`'{}'::text[]`),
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
    check(
      "role_employment_type_known",
      sql`${t.employmentType} is null or ${t.employmentType} in ('full_time','part_time','contract','temporary','internship')`,
    ),
    check("role_pay_unit_known", sql`${t.payUnit} is null or ${t.payUnit} in ('hour','week','month','year')`),
    check("role_pay_min_positive", sql`${t.payMin} is null or ${t.payMin} > 0`),
    check("role_pay_max_not_below_min", sql`${t.payMax} is null or (${t.payMin} is not null and ${t.payMax} >= ${t.payMin})`),
    check("role_pay_unit_with_min", sql`(${t.payUnit} is null) = (${t.payMin} is null)`),
  ],
);

/** Epic 16 story 2: the staff on a role's hiring team, besides its lead. Staff data only. */
export const roleTeamMember = pgTable(
  "role_team_member",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => role.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    /** Epic 16 story 1: this member asked to be emailed about new applicants for this role. */
    newApplicantAlerts: boolean("new_applicant_alerts").notNull().default(false),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.userId] }), index("role_team_member_user_idx").on(t.userId)],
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

/**
 * Story 13.4 (E13-REQ-34): where a role's job is posted by hand on a job board.
 * `board_key` is a manual board's key (data/hiring/job-boards.ts) or `other`;
 * only `other` carries a name and address. One live (not taken down) mark per role and board.
 * Role data, not applicant data.
 */
export const jobBoardPost = pgTable(
  "job_board_post",
  {
    id: uuid("id").primaryKey(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => role.id),
    boardKey: text("board_key").notNull(),
    boardName: text("board_name"),
    boardUrl: text("board_url"),
    postedOn: date("posted_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }),
    takenDownOn: date("taken_down_on", { mode: "string" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("job_board_post_role_id_idx").on(t.roleId),
    uniqueIndex("job_board_post_role_board_unique").on(t.roleId, t.boardKey).where(sql`${t.boardKey} <> 'other' and ${t.takenDownOn} is null`),
    check("job_board_post_ends_after_posted", sql`${t.endsOn} is null or ${t.endsOn} >= ${t.postedOn}`),
    check("job_board_post_name_when_other", sql`(${t.boardKey} = 'other') = (${t.boardName} is not null)`),
    check("job_board_post_url_only_other", sql`${t.boardUrl} is null or ${t.boardKey} = 'other'`),
    check("job_board_post_name_length", sql`${t.boardName} is null or char_length(${t.boardName}) between 1 and 80`),
    check("job_board_post_url_length", sql`${t.boardUrl} is null or char_length(${t.boardUrl}) between 1 and 500`),
  ],
);

/**
 * The posting kit and short posts the AI wrote for a role (./role-posts.ts),
 * one row per role. All of it is made from the public job page: no applicant
 * data. `edits` holds what a person changed, which a new run never touches.
 */
export const rolePosts = pgTable("role_posts", {
  roleId: uuid("role_id")
    .primaryKey()
    .references(() => role.id, { onDelete: "cascade" }),
  /** What the last successful run wrote, and the hash of the public fields it was written from. */
  written: jsonb("written").$type<WrittenPosts>(),
  writtenHash: text("written_hash"),
  writtenAt: utc("written_at"),
  writtenBy: uuid("written_by").references(() => user.id),
  /** A person's own text per piece, with the public fields' hash it was saved against. */
  edits: jsonb("edits").$type<PostEdits>().notNull().default({}),
  editedAt: utc("edited_at"),
  editedBy: uuid("edited_by").references(() => user.id),
  /** Set while a run is out, so two saves or tabs make one call. */
  claimedAt: utc("claimed_at"),
  claimedHash: text("claimed_hash"),
  failedAt: utc("failed_at"),
  failedHash: text("failed_hash"),
  /** Automatic runs on `runsOn` (church date), capped. */
  runsOn: date("runs_on", { mode: "string" }),
  runs: integer("runs").notNull().default(0),
});
