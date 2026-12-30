// The tables for offboarding: its list of steps and the three jobs both lists use.

import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { listOf, utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { possessionKinds, type PossessionKind } from "./possession-kinds";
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
