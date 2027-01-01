// The tables for form answers, candidate steps, submissions and assessment results.

import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { document, user } from "@/data/core/schema";
import type { AssessmentFields, AssessmentKey, AssessmentSource } from "../assessments";
import type { StepKind } from "../setup-definition";
import { application } from "./applications";

/** One answered form question, with its label copied at submission (E04-REQ-24). */
export type FormAnswer = {
  questionId: string;
  label: string;
  answer: string;
  /** The links given to a video question; `answer` then lists them as text too. */
  videos?: { url: string; note: string }[];
};

/**
 * The answers to a role's own form questions given with an application
 * (E04-REQ-24, story 4.3): one row per application, part of applying, not a
 * step. Each answer keeps its question's label as asked, so the profile reads
 * right whatever later versions say. Applicant data (E06 purges it).
 */
export const applicationFormAnswer = pgTable("application_form_answer", {
  applicationId: uuid("application_id")
    .primaryKey()
    .references(() => application.id),
  content: jsonb("content").$type<FormAnswer[]>().notNull(),
  createdAt: utc("created_at").notNull().defaultNow(),
});

/** AD-E4-7: a step sent to an applicant is To do until they submit it. */
export const candidateStepStatuses = ["sent", "completed"] as const;
export type CandidateStepStatus = (typeof candidateStepStatuses)[number];

/**
 * One candidate step's state for one application (E04-REQ-27..32, AD-E4-7).
 * `step_id` is the step's id in the application's own setup version; a step
 * with no row is "Not sent". `sent_by` is null when the step opened on apply.
 * Applicant data (E06 purges it).
 */
export const candidateStep = pgTable(
  "candidate_step",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    stepId: uuid("step_id").notNull(),
    kind: text("kind").$type<StepKind>().notNull(),
    status: text("status").$type<CandidateStepStatus>().notNull(),
    /** Null when staff recorded a step that was never sent (migration 0069). */
    sentAt: utc("sent_at"),
    sentBy: uuid("sent_by").references(() => user.id),
    completedAt: utc("completed_at"),
  },
  (t) => [
    unique("candidate_step_application_step_unique").on(t.applicationId, t.stepId),
    check("candidate_step_kind_allowed", sql`${t.kind} in ('questionnaire', 'intro_video', 'assessments')`),
    check("candidate_step_status_allowed", sql`${t.status} in ('sent', 'completed')`),
    check("candidate_step_sent_at_until_completed", sql`${t.sentAt} is not null or ${t.status} = 'completed'`),
    check("candidate_step_completed_at_when_completed", sql`(${t.status} = 'completed') = (${t.completedAt} is not null)`),
  ],
);

/** One questionnaire answer as submitted, with its question's label and length copied (AD-E4-7). */
export type QuestionnaireAnswer = { questionId: string; label: string; long: boolean; answer: string; /** Staff left a required question blank. */ requiredBlank?: boolean };
/** An intro video as submitted (E04-REQ-33): an `https` link and an optional note. */
export type IntroVideoContent = { kind: "intro_video"; url: string; note: string };
/** An assessments step as submitted (E04-REQ-34): the `assessment_result` rows it recorded. */
export type AssessmentsContent = { kind: "assessments"; resultIds: string[] };
/** What a step submission holds, by step kind. */
export type StepSubmissionContent = { kind: "questionnaire"; answers: QuestionnaireAnswer[] } | IntroVideoContent | AssessmentsContent;

/**
 * What the applicant submitted for a step (E04-REQ-29, 32, AD-E4-7). "Ask
 * again" sets `superseded_at` on the live submission; nothing is deleted, so
 * the profile keeps showing earlier answers. At most one live submission per
 * step. Applicant data (E06 purges it).
 */
export const stepSubmission = pgTable(
  "step_submission",
  {
    id: uuid("id").primaryKey(),
    candidateStepId: uuid("candidate_step_id")
      .notNull()
      .references(() => candidateStep.id),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    content: jsonb("content").$type<StepSubmissionContent>().notNull(),
    submittedAt: utc("submitted_at").notNull(),
    supersededAt: utc("superseded_at"),
    /** The staff member who recorded it for the candidate; null when the candidate sent it. */
    addedBy: uuid("added_by").references(() => user.id),
    /** A completed questionnaire attached by staff as a file. */
    documentId: uuid("document_id").references(() => document.id),
  },
  (t) => [
    index("step_submission_document_idx").on(t.documentId).where(sql`${t.documentId} is not null`),
    index("step_submission_candidate_step_idx").on(t.candidateStepId),
    index("step_submission_application_idx").on(t.applicationId),
    uniqueIndex("step_submission_one_live_idx").on(t.candidateStepId).where(sql`${t.supersededAt} is null`),
  ],
);

/**
 * One assessment result (E04-REQ-34, 35, AD-E4-7, story 4.4): from the
 * application form (`form`), the assessments step (`step`) or recorded by
 * staff (`staff`, `recorded_by` set). `fields` holds the shape of
 * `data/hiring/assessments.ts`; "Other" keeps its name in `other_name`. A
 * newer result of the same assessment (and, for "Other", the same name)
 * sets `superseded_at` on the live one: nothing is edited or deleted.
 * Applicant data (E06 purges it).
 */
export const assessmentResult = pgTable(
  "assessment_result",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    assessment: text("assessment").$type<AssessmentKey>().notNull(),
    otherName: text("other_name"),
    fields: jsonb("fields").$type<AssessmentFields>().notNull(),
    notes: text("notes"),
    documentId: uuid("document_id").references(() => document.id),
    source: text("source").$type<AssessmentSource>().notNull(),
    recordedBy: uuid("recorded_by").references(() => user.id),
    recordedAt: utc("recorded_at").notNull(),
    supersededAt: utc("superseded_at"),
  },
  (t) => [
    index("assessment_result_application_idx").on(t.applicationId),
    index("assessment_result_document_idx").on(t.documentId),
    check("assessment_result_other_name_when_other", sql`(${t.assessment} = 'other') = (${t.otherName} is not null)`),
    check("assessment_result_assessment_allowed", sql`${t.assessment} in ('enneagram', 'disc', 'working_genius', 'clifton_strengths', 'other')`),
    check("assessment_result_source_allowed", sql`${t.source} in ('form', 'step', 'staff')`),
    check("assessment_result_other_name_length", sql`char_length(${t.otherName}) <= 80`),
    check("assessment_result_notes_length", sql`char_length(${t.notes}) <= 2000`),
  ],
);
