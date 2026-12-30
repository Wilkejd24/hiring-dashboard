// What the onboarding dialogs send: the template to start from, a task and the reasons.

import * as z from "zod";
import { needs } from "./onboarding-fits";
import { NOTE_MAX } from "@/data/offboarding/possession-kinds";
import {
  FILE_GONE,
  TASK_DETAILS_MAX,
  TASK_TITLE_MAX,
  assigneeKinds,
  hireTaskKinds,
} from "./onboarding-template-model";
import { ONBOARDING_SKIP_MAX } from "./onboarding-model";
import { isRealDay } from "./hire-start-date";

// ---------------------------------------------------------------------------------------------------------------------
// Story 8.4: start onboarding from a template, per-person edits, task states, Ready, cancel (E08-REQ-22..31).
// ---------------------------------------------------------------------------------------------------------------------

const ISO_DAY = z
  .string({ error: "Enter the due date." })
  .trim()
  .min(1, { error: "Enter the due date." })
  .refine(isRealDay, { error: "Enter the due date as a calendar date." })
  .refine((d) => d >= "2000-01-01" && d <= "2100-12-31", { error: "Enter a due date near the start date." });

/** E08-REQ-22: the template picked in the Start onboarding dialog. */
export const startOnboardingSchema = z.object({
  templateId: z.uuid({ error: "Choose a template." }),
  /** Story 26.9: asked when the template has steps only for some people. */
  fits: z
    .object({ employment: z.enum(["employee", "contractor"]), fullTime: z.boolean(), pastor: z.boolean(), needs: z.array(z.enum(needs)).transform((v) => needs.filter((n) => v.includes(n))) })
    .nullish()
    .transform((v) => v ?? null),
});

/** E08-REQ-25: one task on one person's checklist, as the add and edit dialogs send it. */
export const checklistTaskSchema = z
  .object({
    title: z
      .string({ error: "Enter a title." })
      .trim()
      .min(1, { error: "Enter a title." })
      .max(TASK_TITLE_MAX, { error: `Keep the title to ${TASK_TITLE_MAX} characters or fewer.` })
      .refine((v) => !/[\r\n]/.test(v), { error: "Keep the title on one line." }),
    details: z
      .string()
      .trim()
      .max(TASK_DETAILS_MAX, { error: `Keep the details to ${TASK_DETAILS_MAX.toLocaleString("en-US")} characters or fewer.` })
      .nullish()
      .transform((v) => (v ? v : null)),
    assigneeKind: z.enum(assigneeKinds, { error: "Choose who does it." }),
    assigneeUserId: z.uuid({ error: "Choose a staff member." }).nullish().transform((v) => v ?? null),
    hireTaskKind: z.enum(hireTaskKinds, { error: "Choose what the new hire does." }).nullish().transform((v) => v ?? null),
    dueDate: ISO_DAY,
    /** The file to read: left out keeps what the task has, null takes it off. */
    companyFileId: z.uuid({ error: FILE_GONE }).nullable().optional(),
  })
  .superRefine((t, ctx) => {
    if (t.assigneeKind === "user" && !t.assigneeUserId) ctx.addIssue({ code: "custom", path: ["assigneeUserId"], message: "Choose a staff member." });
    if (t.assigneeKind === "new_hire" && !t.hireTaskKind) ctx.addIssue({ code: "custom", path: ["hireTaskKind"], message: "Choose what the new hire does." });
  })
  .transform((t) => ({
    ...t,
    assigneeUserId: t.assigneeKind === "user" ? t.assigneeUserId : null,
    hireTaskKind: t.assigneeKind === "new_hire" ? t.hireTaskKind : null,
  }));
export type ChecklistTaskInput = z.output<typeof checklistTaskSchema>;

const reasonOf = (message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(ONBOARDING_SKIP_MAX, { error: `Keep the reason under ${ONBOARDING_SKIP_MAX} characters.` });

/** E08-REQ-25, 26: skipping or removing a task needs a reason. */
export const skipTaskSchema = z.object({ reason: reasonOf("Enter a reason.") });
/** E08-REQ-27: a staff member ticking a New hire task for them says why ("done on paper"). */
export const doneTaskSchema = z.object({ note: z.string().trim().max(ONBOARDING_SKIP_MAX, { error: `Keep the note under ${ONBOARDING_SKIP_MAX} characters.` }).nullish().transform((v) => v || null), givenNote: z.string().trim().max(NOTE_MAX, { error: `Keep the note to ${NOTE_MAX} characters or fewer.` }).nullish().transform((v) => v || null) });
/** Story 26.10: "Add something else" on a new hire's page. */
export const addedLineSchema = z.object({
  label: z.string({ error: "Say what it is." }).trim().min(1, { error: "Say what it is." }).max(NOTE_MAX, { error: `Keep the name to ${NOTE_MAX} characters or fewer.` }),
  note: z.string().trim().max(NOTE_MAX, { error: `Keep the note to ${NOTE_MAX} characters or fewer.` }).nullish().transform((v) => v || null),
});
/** E08-REQ-30: cancelling needs a reason. */
export const cancelOnboardingSchema = z.object({ reason: reasonOf("Enter a reason.") });
