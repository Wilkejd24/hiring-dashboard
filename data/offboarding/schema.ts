// The tables for offboarding: its list of steps, the three jobs both lists use, and what each staff member has.

import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { listOf, utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { NOTE_MAX, OTHER, possessionKinds, type PossessionKind } from "./possession-kinds";
import { jobs, stepMarks, stepParts, stepWhos, type Job, type StepMark, type StepPart, type StepWho } from "./step-kinds";

/** Story 26.2: the one offboarding list. Starting an offboarding copies it, so changing it changes none already started. */
export const offboardingStep = pgTable(
  "offboarding_step",
  {
    id: uuid("id").primaryKey(),
    part: text("part").$type<StepPart>().notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
    who: text("who").$type<StepWho>().notNull(),
    whoUserId: uuid("who_user_id").references(() => user.id),
    takesBack: text("takes_back").$type<PossessionKind>(),
    mark: text("mark").$type<StepMark>(),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("offboarding_step_part_idx").on(t.part, t.position),
    uniqueIndex("offboarding_step_mark_idx").on(t.mark),
    check("offboarding_step_part_known", sql`${t.part} in (${listOf(stepParts)})`),
    check("offboarding_step_who_known", sql`${t.who} in (${listOf(stepWhos)})`),
    check("offboarding_step_user_who", sql`(${t.who} = 'user') = (${t.whoUserId} is not null)`),
    check("offboarding_step_takes_back_known", sql`${t.takesBack} is null or ${t.takesBack} in (${listOf(possessionKinds)})`),
    check("offboarding_step_mark_known", sql`${t.mark} is null or ${t.mark} in (${listOf(stepMarks)})`),
    check("offboarding_step_title_length", sql`char_length(${t.title}) between 1 and 120`),
    check("offboarding_step_details_length", sql`${t.details} is null or char_length(${t.details}) between 1 and 2000`),
  ],
);

/** Story 26.2: Office, Tech and Payroll are each one staff member or nobody. No row means nobody yet. */
export const staffJob = pgTable(
  "staff_job",
  {
    job: text("job").$type<Job>().primaryKey(),
    userId: uuid("user_id").references(() => user.id),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [check("staff_job_known", sql`${t.job} in (${listOf(jobs)})`)],
);

/**
 * Story 26.3: what a staff member was given. No row means not on record. It belongs to the person in Settings, People,
 * never to an application, so deleting an applicant's records leaves it. The note is never logged or searched.
 */
export const possession = pgTable(
  "possession",
  {
    id: uuid("id").primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => user.id),
    kind: text("kind").$type<PossessionKind | typeof OTHER>().notNull(),
    /** What a line added by hand is. */
    label: text("label"),
    has: boolean("has").notNull(),
    note: text("note"),
    givenOn: date("given_on", { mode: "string" }),
    /** Story 26.10: the onboarding that gave it. No foreign key: it stays when the applicant's records are deleted. */
    onboardingId: uuid("onboarding_id"),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("possession_person_idx").on(t.personId),
    uniqueIndex("possession_person_kind_idx").on(t.personId, t.kind).where(sql`${t.kind} <> 'other'`),
    check("possession_kind_known", sql`${t.kind} in (${listOf([...possessionKinds, OTHER])})`),
    check("possession_label_when_other", sql`(${t.kind} = 'other') = (${t.label} is not null)`),
    check("possession_label_length", sql`${t.label} is null or char_length(${t.label}) between 1 and ${sql.raw(String(NOTE_MAX))}`),
    check("possession_note_length", sql`${t.note} is null or char_length(${t.note}) between 1 and ${sql.raw(String(NOTE_MAX))}`),
  ],
);
