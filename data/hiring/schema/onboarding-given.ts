// Story 26.10: the things given to a new hire that no step names.

import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";
import { NOTE_MAX } from "@/data/offboarding/possession-kinds";
import { onboarding } from "./onboarding";

/**
 * "Add something else" on a new hire's page while nobody has said which portal account is theirs. Naming it moves each
 * line to `possession`. Applicant data until then: purged with the application, and in the export. Never logged.
 */
export const onboardingExtra = pgTable(
  "onboarding_extra",
  {
    id: uuid("id").primaryKey(),
    onboardingId: uuid("onboarding_id")
      .notNull()
      .references(() => onboarding.id),
    label: text("label").notNull(),
    note: text("note"),
    givenOn: date("given_on", { mode: "string" }).notNull(),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => user.id),
  },
  (t) => [
    index("onboarding_extra_onboarding_idx").on(t.onboardingId),
    check("onboarding_extra_label_length", sql`char_length(${t.label}) between 1 and ${sql.raw(String(NOTE_MAX))}`),
    check("onboarding_extra_note_length", sql`${t.note} is null or char_length(${t.note}) between 1 and ${sql.raw(String(NOTE_MAX))}`),
  ],
);
