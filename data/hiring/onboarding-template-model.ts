import * as z from "zod";
import { gives } from "./onboarding-gives";
import { fitFlags } from "./onboarding-fits";
import { hireTaskKinds, templateAssigneeKinds, type AssigneeKind, type HireTaskKind } from "./onboarding-labels";
export * from "./onboarding-labels";

/**
 * Onboarding checklist templates (Epic 8, story 8.3, E08-REQ-14..21). One pure
 * module with no database or Node imports, so the Settings forms use the same
 * rules the server does. The starter template is also the seed of migration
 * `0029_onboarding_templates`; `tests/integration/onboarding-templates.test.ts`
 * compares the two, and the test reset puts it back.
 */

export const TEMPLATE_NAME_MAX = 120;
export const TASK_TITLE_MAX = 120;
export const TASK_DETAILS_MAX = 2000;
/** E08-REQ-16: a whole number of days from the start date. */
export const DUE_DAY_MIN = -60;
export const DUE_DAY_MAX = 90;

export const HIRE_TASK_KIND_HINTS: Record<HireTaskKind, string> = {
  acknowledge: "The new hire opens one attached file and ticks that they have read it.",
  upload: "The new hire uploads a file.",
  details: "The new hire gives a preferred name, an address and an emergency contact.",
  tick: "The new hire ticks the box when it is done.",
};

export const DUPLICATE_ONBOARDING_TEMPLATE_NAME = "A template with this name already exists.";
export const TEMPLATE_GONE = "This template isn't available. Reload the page.";
export const TEMPLATE_CHANGED = "This template changed since you opened it. Reload the page.";
export const TEMPLATE_RETIRED = "This template is retired. Restore it before adding tasks.";
export const TASK_GONE = "This task isn't available. Reload the page.";
export const ASSIGNEE_GONE = "Choose an active staff member.";
export const FILE_GONE = "That file isn't available. Attach it again.";

/** "14 days before the start date", "On the start date", "30 days after the start date". */
export function dueDayLabel(day: number): string {
  if (day === 0) return "On the start date";
  const n = Math.abs(day);
  return `${n} ${n === 1 ? "day" : "days"} ${day < 0 ? "before" : "after"} the start date`;
}

export const onboardingTemplateNameSchema = z.object({
  name: z
    .string({ error: "Enter a name." })
    .trim()
    .min(1, { error: "Enter a name." })
    .max(TEMPLATE_NAME_MAX, { error: `Keep the name to ${TEMPLATE_NAME_MAX} characters or fewer.` })
    .refine((v) => !/[\r\n]/.test(v), { error: "Keep the name on one line." }),
});

const DUE_DAY_MESSAGE = `Enter a whole number of days from ${DUE_DAY_MIN} to ${DUE_DAY_MAX}.`;

/** The raw task as the form sends it (a due day may arrive as typed text). */
export const templateTaskSchema = z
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
    assigneeKind: z.enum(templateAssigneeKinds, { error: "Choose who does it." }),
    assigneeUserId: z.uuid({ error: "Choose a staff member." }).nullish().transform((v) => v ?? null),
    // Typed text arrives as a string; an empty box is not a zero.
    dueDay: z.preprocess(
      (v) => (typeof v === "string" ? (v.trim() === "" ? Number.NaN : Number(v)) : v),
      z.number({ error: DUE_DAY_MESSAGE }).int({ error: DUE_DAY_MESSAGE }).min(DUE_DAY_MIN, { error: DUE_DAY_MESSAGE }).max(DUE_DAY_MAX, { error: DUE_DAY_MESSAGE }),
    ),
    onlyIfMinors: z.boolean().default(false),
    onlyFor: z.array(z.enum(fitFlags)).default([]).transform((v) => fitFlags.filter((f) => v.includes(f))),
    gives: z.enum(gives, { error: "Choose from the list." }).nullish().transform((v) => v ?? null),
    hireTaskKind: z.enum(hireTaskKinds, { error: "Choose what the new hire does." }).nullish().transform((v) => v ?? null),
    companyFileId: z.uuid().nullish().transform((v) => v ?? null),
  })
  .superRefine((t, ctx) => {
    if (t.assigneeKind === "user" && !t.assigneeUserId) ctx.addIssue({ code: "custom", path: ["assigneeUserId"], message: "Choose a staff member." });
    if (t.assigneeKind === "new_hire" && !t.hireTaskKind) ctx.addIssue({ code: "custom", path: ["hireTaskKind"], message: "Choose what the new hire does." });
  })
  // Fields that do not apply are dropped, so a task never keeps a stale staff member, kind or file.
  .transform((t) => ({
    ...t,
    assigneeUserId: t.assigneeKind === "user" ? t.assigneeUserId : null,
    hireTaskKind: t.assigneeKind === "new_hire" ? t.hireTaskKind : null,
    gives: t.assigneeKind === "new_hire" ? null : t.gives,
    companyFileId: t.assigneeKind === "new_hire" && t.hireTaskKind === "acknowledge" ? t.companyFileId : null,
  }));

export type TemplateTaskInput = z.output<typeof templateTaskSchema>;
export type TemplateTaskFormInput = z.input<typeof templateTaskSchema>;

/** First message per field, for the form. */
export function templateTaskFieldErrors(input: unknown): Record<string, string> | null {
  const parsed = templateTaskSchema.safeParse(input);
  if (parsed.success) return null;
  const out: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

const span = (days: number) => (days === 14 ? "two weeks" : days === 1 ? "one day" : `${days} days`);

/** Story 26.2: "from two weeks before to the first 90 days", the stretch a list covers around the start date. */
export function dueSpanWords({ first, last }: { first: number; last: number }): string {
  const from = first < 0 ? `${span(-first)} before` : "the first day";
  const to = last > 7 ? `the first ${last} days` : last > 0 ? "the first week" : last === 0 ? "the first day" : `${span(-last)} before`;
  return from === to ? `on ${from}` : `from ${from} to ${to}`;
}

/** The sort the templates show and Start onboarding copies in (E08-REQ-19): due day, then the order the user set. */
export function compareTemplateTasks(a: { dueDay: number; position: number }, b: { dueDay: number; position: number }): number {
  return a.dueDay - b.dueDay || a.position - b.position;
}

export type StarterTask = {
  id: string;
  title: string;
  assigneeKind: AssigneeKind;
  hireTaskKind: HireTaskKind | null;
  dueDay: number;
  onlyIfMinors: boolean;
  details: string | null;
};

/** E08-REQ-20, with fixed ids so the seed, the test reset and the tests agree. */
export const STARTER_TEMPLATE_ID = "0193c000-0000-7000-8000-0000000000e1";
export const STARTER_TEMPLATE_NAME = "New staff member";

const task = (n: number, t: Omit<StarterTask, "id" | "onlyIfMinors" | "details"> & { onlyIfMinors?: boolean; details?: string }): StarterTask => ({
  id: `0193c000-0000-7000-8000-0000000000f${n.toString(16)}`,
  onlyIfMinors: false,
  details: null,
  ...t,
});

/** What a 60 or 90-day check-in asks of its owner. Not a performance review: the task note is all there is. */
export const CHECK_IN_DETAILS = "Ask what is going well, what is hard, and what they need.";

export const STARTER_TASKS: readonly StarterTask[] = [
  task(1, { title: "Send the welcome", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: -14 }),
  task(2, { title: "Prepare the workspace and keys", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: -3 }),
  task(3, { title: "Church email account", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: -3 }),
  task(4, { title: "Staff handbook acknowledged", assigneeKind: "new_hire", hireTaskKind: "acknowledge", dueDay: -3 }),
  task(5, { title: "Emergency contact", assigneeKind: "new_hire", hireTaskKind: "details", dueDay: -3 }),
  task(6, { title: "Child-safety policy acknowledged", assigneeKind: "new_hire", hireTaskKind: "acknowledge", dueDay: -3, onlyIfMinors: true }),
  task(7, { title: "First-day welcome", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: 0 }),
  task(8, { title: "30-day check-in", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: 30 }),
  // Story 20.4 (migration `0076_check_ins`).
  task(9, { title: "60-day check-in", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: 60, details: CHECK_IN_DETAILS }),
  task(10, { title: "90-day check-in", assigneeKind: "hiring_manager", hireTaskKind: null, dueDay: 90, details: CHECK_IN_DETAILS }),
];
