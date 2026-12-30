// The tables for one person's offboarding: the offboarding itself and its own copy of the steps.

import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { listOf, utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { possessionKinds, type PossessionKind } from "./possession-kinds";
import { possession } from "./schema";
import { stepMarks, stepParts, stepWhos, type StepMark, type StepPart, type StepWho } from "./step-kinds";

/** Story 26.4. It holds no reason for leaving, and no box asks for one. */
export const offboarding = pgTable(
  "offboarding",
  {
    id: uuid("id").primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => user.id),
    runnerId: uuid("runner_id")
      .notNull()
      .references(() => user.id),
    lastDay: date("last_day", { mode: "string" }).notNull(),
    startedOn: date("started_on", { mode: "string" }).notNull(),
    /** Story 26.6: the last day was already today when it was started, so access and email come first. */
    sameDay: boolean("same_day").notNull(),
    /** Who gets their new mail, once somebody has been chosen. */
    emailToId: uuid("email_to_id").references(() => user.id),
    /** Story 26.8: since when the others see their own steps. */
    shownAt: utc("shown_at"),
    shownBy: uuid("shown_by").references(() => user.id),
    /** "Robin is staying". */
    endedAt: utc("ended_at"),
    endedBy: uuid("ended_by").references(() => user.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [index("offboarding_person_idx").on(t.personId), check("offboarding_runner_not_leaver", sql`${t.runnerId} <> ${t.personId}`)],
);

export const offboardingTask = pgTable(
  "offboarding_task",
  {
    id: uuid("id").primaryKey(),
    offboardingId: uuid("offboarding_id")
      .notNull()
      .references(() => offboarding.id, { onDelete: "cascade" }),
    part: text("part").$type<StepPart>().notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
    who: text("who").$type<StepWho>().notNull(),
    /** For a job, who held it when this was started; for a staff member, them. */
    whoUserId: uuid("who_user_id").references(() => user.id),
    takesBack: text("takes_back").$type<PossessionKind>(),
    /** The line added by hand that this step collects. */
    possessionId: uuid("possession_id").references(() => possession.id, { onDelete: "set null" }),
    mark: text("mark").$type<StepMark>(),
    doneAt: utc("done_at"),
    doneBy: uuid("done_by").references(() => user.id),
    /** "Not needed". */
    skippedAt: utc("skipped_at"),
    skippedBy: uuid("skipped_by").references(() => user.id),
    /** Ticking this took the thing off their record, so unticking puts it back. */
    tookBack: boolean("took_back").notNull().default(false),
  },
  (t) => [
    index("offboarding_task_offboarding_idx").on(t.offboardingId),
    index("offboarding_task_who_idx").on(t.whoUserId),
    check("offboarding_task_part_known", sql`${t.part} in (${listOf(stepParts)})`),
    check("offboarding_task_who_known", sql`${t.who} in (${listOf(stepWhos)})`),
    check("offboarding_task_takes_back_known", sql`${t.takesBack} is null or ${t.takesBack} in (${listOf(possessionKinds)})`),
    check("offboarding_task_mark_known", sql`${t.mark} is null or ${t.mark} in (${listOf(stepMarks)})`),
    check("offboarding_task_done_or_skipped", sql`${t.doneAt} is null or ${t.skippedAt} is null`),
    check("offboarding_task_title_length", sql`char_length(${t.title}) between 1 and 120`),
    check("offboarding_task_details_length", sql`${t.details} is null or char_length(${t.details}) between 1 and 2000`),
  ],
);
