// The tables for onboarding, its checklists, templates and company files.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, listOf, utc } from "@/data/core/column-types";
import { documentMediaTypes, type DocumentMediaType } from "@/data/core/document-types";
import { document, user } from "@/data/core/schema";
import { fitFlags, type Fit, type FitAnswers } from "@/data/hiring/onboarding-fits";
import { gives, type Gives } from "@/data/hiring/onboarding-gives";
import { hireTaskKinds, templateAssigneeKinds, type AssigneeKind, type HireTaskKind, type TemplateAssigneeKind } from "../onboarding-labels";
import type { QuickWordKey } from "../quick-word-model";
import { application } from "./applications";

/**
 * Epic 8 story 8.1 (AD-E8-1, AD-E8-2): one row per Hired application, created in the transaction that marks it
 * Hired. `start_date` is a church-time calendar date (day 0). Later stories add the task, welcome and reminder
 * columns. Applicant data: purged with the application (E06).
 */
export const onboarding = pgTable(
  "onboarding",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    startDate: date("start_date", { mode: "string" }).notNull(),
    status: text("status").notNull().default("not_started"),
    /** Story 8.4: the template the checklist was copied from, and the cancellation (AD-E8-3). */
    templateId: uuid("template_id").references(() => onboardingTemplate.id),
    /** Story 26.9: what "Start onboarding" was told, when the template asked. */
    fits: jsonb("fits").$type<FitAnswers>(),
    /** Story 26.10: the new hire's portal account, once a Portal admin has said which it is. */
    staffUserId: uuid("staff_user_id").references(() => user.id),
    cancelledAt: utc("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => user.id),
    cancelReason: text("cancel_reason"),
    /** Story 8.5 (E08-REQ-33): what the welcome page tells the new hire. Logistics only. */
    arrivalTime: time("arrival_time", { precision: 0 }),
    place: text("place"),
    contactUserId: uuid("contact_user_id").references(() => user.id),
    bring: text("bring"),
    schedule: jsonb("schedule").$type<{ time: string; title: string }[]>().notNull().default(sql`'[]'::jsonb`),
    welcomeSentAt: utc("welcome_sent_at"),
    /** Story 20.1: the personal note on the new hire's page, who it is from, and two people they will meet. */
    note: text("note"),
    noteFromUserId: uuid("note_from_user_id").references(() => user.id),
    buddyUserId: uuid("buddy_user_id").references(() => user.id),
    supervisorUserId: uuid("supervisor_user_id").references(() => user.id),
    /** Story 8.7 (AD-E8-6): each reminder to the new hire goes out at most once; the claim is this column. */
    reminder7SentAt: utc("reminder_7_sent_at"),
    reminder2SentAt: utc("reminder_2_sent_at"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("onboarding_application_unique").on(t.applicationId),
    check("onboarding_status_known", sql`${t.status} in ('not_started', 'active', 'cancelled')`),
    check("onboarding_place_length", sql`${t.place} is null or char_length(${t.place}) <= 300`),
    check("onboarding_bring_length", sql`${t.bring} is null or char_length(${t.bring}) <= 1000`),
    check("onboarding_note_length", sql`${t.note} is null or char_length(${t.note}) <= 600`),
    check("onboarding_schedule_array", sql`jsonb_typeof(${t.schedule}) = 'array' and jsonb_array_length(${t.schedule}) <= 10`),
    check(
      "onboarding_cancelled_together",
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} is not null and ${t.cancelledBy} is not null and ${t.cancelReason} is not null)`,
    ),
  ],
);

/** Story 20.1: "Good to know" on the new hire's page, the same for every hire: one row holding up to six items. */
export const onboardingGoodToKnow = pgTable(
  "onboarding_good_to_know",
  {
    id: integer("id").primaryKey(),
    items: jsonb("items").$type<{ question: string; answer: string }[]>().notNull(),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("onboarding_good_to_know_single", sql`${t.id} = 1`),
    check("onboarding_good_to_know_items", sql`jsonb_typeof(${t.items}) = 'array' and jsonb_array_length(${t.items}) <= 6`),
  ],
);

/**
 * Story 8.4 (AD-E8-2, AD-E8-3): one task copied from a template onto one person's checklist. The copy never changes
 * when the template does. `due_date` is stored (start date + due day, church time). A removed task is kept as Skipped
 * with a reason, never deleted. Done by the new hire themselves: no `done_by`. Applicant data: purged with the application.
 */
export const onboardingTask = pgTable(
  "onboarding_task",
  {
    id: uuid("id").primaryKey(),
    onboardingId: uuid("onboarding_id")
      .notNull()
      .references(() => onboarding.id),
    copiedFrom: uuid("copied_from").references(() => onboardingTemplateTask.id, { onDelete: "set null" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
    assigneeKind: text("assignee_kind").$type<AssigneeKind>().notNull(),
    assigneeUserId: uuid("assignee_user_id").references(() => user.id),
    hireTaskKind: text("hire_task_kind").$type<HireTaskKind>(),
    companyFileId: uuid("company_file_id").references(() => companyFile.id),
    /** Story 26.10: what ticking this step gives, and the short note written when it was ticked. */
    gives: text("gives").$type<Gives>(),
    givenNote: text("given_note"),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    state: text("state").notNull().default("open"),
    doneAt: utc("done_at"),
    doneBy: uuid("done_by").references(() => user.id),
    /** Why a staff member ticked a New hire task for them ("done on paper"). */
    doneNote: text("done_note"),
    skipReason: text("skip_reason"),
    skippedAt: utc("skipped_at"),
    skippedBy: uuid("skipped_by").references(() => user.id),
    /** Story 8.6: when the new hire ticked "I have read this" (E08-REQ-40), and the document an Upload task stored (E08-REQ-41). */
    acknowledgedAt: utc("acknowledged_at"),
    documentId: uuid("document_id").references(() => document.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("onboarding_task_onboarding_idx").on(t.onboardingId, t.dueDate, t.position),
    index("onboarding_task_open_due_idx").on(t.state, t.dueDate).where(sql`${t.state} = 'open'`),
    check("onboarding_task_state_known", sql`${t.state} in ('open', 'done', 'skipped')`),
    check("onboarding_task_skipped_reason", sql`(${t.state} = 'skipped') = (${t.skipReason} is not null)`),
    check("onboarding_task_done_at", sql`(${t.state} = 'done') = (${t.doneAt} is not null)`),
    check("onboarding_task_given_note_length", sql`${t.givenNote} is null or char_length(${t.givenNote}) between 1 and 80`),
    check("onboarding_task_title_length", sql`char_length(${t.title}) between 1 and 120`),
  ],
);

/**
 * Story 8.6 (AD-E8-4): the new hire's address and emergency contact, sealed with AES-GCM (`new-hire-details-seal.ts`).
 * Sensitive personal data and a third party's name and phone: never selected into history, audit, logs, search or
 * messages. Applicant data: purged with the application (E06).
 */
export const newHireDetails = pgTable("new_hire_details", {
  onboardingId: uuid("onboarding_id")
    .primaryKey()
    .references(() => onboarding.id),
  sealed: bytea("sealed").notNull(),
  keyVersion: smallint("key_version").notNull().default(1),
  submittedAt: utc("submitted_at").notNull(),
  updatedAt: utc("updated_at").notNull(),
});

/**
 * Story 20.4, "A quick word": the new hire's one saved answer to each of the two questions. Personal: never in logs,
 * audit details, emails or search. `read_at` is when whoever runs the onboarding marked it read; a changed answer
 * clears it. Applicant data: purged with the application (E06) and in the export.
 */
export const onboardingAnswer = pgTable(
  "onboarding_answer",
  {
    onboardingId: uuid("onboarding_id")
      .notNull()
      .references(() => onboarding.id),
    question: text("question").$type<QuickWordKey>().notNull(),
    body: text("body").notNull(),
    answeredAt: utc("answered_at").notNull(),
    readAt: utc("read_at"),
  },
  (t) => [
    primaryKey({ columns: [t.onboardingId, t.question] }),
    check("onboarding_answer_question_known", sql`${t.question} in ('before', 'since')`),
    check("onboarding_answer_body_length", sql`char_length(${t.body}) between 1 and 500`),
  ],
);

/*
 * Onboarding checklist templates (Epic 8, story 8.3, E08-REQ-14..21). Church
 * content, not applicant data: the applicant purge never touches these tables
 * (AD-E8-5), and none references `application`. Copies made from a template
 * (story 8.4) are independent rows.
 */


/**
 * A file the church attaches to a template task (a handbook to read and
 * acknowledge, E08-REQ-18). Stored with the document rules of
 * `data/core/document-types.ts`, in the private bucket under `company/<id>`
 * (no names in keys, AD-16). Not an applicant document. `removed_at` is set
 * when no template task uses the file any more; the object is kept.
 */
export const companyFile = pgTable(
  "company_file",
  {
    id: uuid("id").primaryKey(),
    storageKey: text("storage_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    mediaType: text("media_type").$type<DocumentMediaType>().notNull(),
    byteSize: integer("byte_size").notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    removedAt: utc("removed_at"),
  },
  (t) => [
    check("company_file_media_type_allowed", sql`${t.mediaType} in (${listOf(documentMediaTypes)})`),
    check("company_file_size_positive", sql`${t.byteSize} > 0`),
  ],
);

/** An onboarding checklist template (E08-REQ-15). Never deleted: retired, then restored. */
export const onboardingTemplate = pgTable(
  "onboarding_template",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    retiredAt: utc("retired_at"),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("onboarding_template_name_lower_idx").on(sql`lower(${t.name})`),
    check("onboarding_template_name_length", sql`char_length(${t.name}) between 1 and 120`),
  ],
);

/**
 * One task of a template (E08-REQ-16, 17). `due_day` counts days from the
 * start date. `position` is the order the user set among tasks that share a
 * due day (E08-REQ-19). A new hire task has a kind; only a "Read and
 * acknowledge" one has a file, and may lack it until the user attaches it.
 */
export const onboardingTemplateTask = pgTable(
  "onboarding_template_task",
  {
    id: uuid("id").primaryKey(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => onboardingTemplate.id),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
    assigneeKind: text("assignee_kind").$type<TemplateAssigneeKind>().notNull(),
    assigneeUserId: uuid("assignee_user_id").references(() => user.id),
    dueDay: integer("due_day").notNull(),
    onlyIfMinors: boolean("only_if_minors").notNull().default(false),
    /** Story 26.9: a step only for these; all must be true. None: everyone. */
    onlyFor: text("only_for").array().$type<Fit[]>().notNull().default(sql`'{}'`),
    /** Unused since 2026-12-22: such tasks are copied like any other; kept to avoid a migration. */
    onlyIfMinisterial: boolean("only_if_ministerial").notNull().default(false),
    /** Story 26.10: what ticking the copied step gives. */
    gives: text("gives").$type<Gives>(),
    hireTaskKind: text("hire_task_kind").$type<HireTaskKind>(),
    companyFileId: uuid("company_file_id").references(() => companyFile.id),
  },
  (t) => [
    check("onboarding_template_task_gives_known", sql`${t.gives} is null or (${t.gives} in (${sql.raw(gives.map((g) => `'${g}'`).join(", "))}) and ${t.assigneeKind} <> 'new_hire')`),
    index("onboarding_template_task_template_idx").on(t.templateId, t.dueDay, t.position),
    check("onboarding_template_task_title_length", sql`char_length(${t.title}) between 1 and 120`),
    check("onboarding_template_task_details_length", sql`${t.details} is null or char_length(${t.details}) between 1 and 2000`),
    check("onboarding_template_task_only_for_known", sql`${t.onlyFor} <@ array[${sql.raw(fitFlags.map((f) => `'${f}'`).join(", "))}]::text[]`),
    check("onboarding_template_task_due_day_range", sql`${t.dueDay} between -60 and 90`),
    check("onboarding_template_task_assignee_kind", sql`${t.assigneeKind} in (${listOf(templateAssigneeKinds)})`),
    check("onboarding_template_task_hire_kind", sql`${t.hireTaskKind} is null or ${t.hireTaskKind} in (${sql.raw(hireTaskKinds.map((k) => `'${k}'`).join(", "))})`),
    check("onboarding_template_task_user_assignee", sql`(${t.assigneeKind} = 'user') = (${t.assigneeUserId} is not null)`),
    check("onboarding_template_task_new_hire_kind", sql`(${t.assigneeKind} = 'new_hire') = (${t.hireTaskKind} is not null)`),
    check("onboarding_template_task_file_only_acknowledge", sql`${t.companyFileId} is null or ${t.hireTaskKind} = 'acknowledge'`),
  ],
);
