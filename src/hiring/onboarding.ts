import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/src/core/church-date";
import { seesOnlyTasks } from "@/src/identity/permissions";
import { accessColumns, whoSeesOnlyTasks } from "@/src/identity/who-can";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { person, user } from "@/src/core/schema";
import { NotPermittedError } from "@/src/core/errors";
import {
  ASSIGNEE_GONE,
  FILE_GONE,
  TASK_DETAILS_MAX,
  TASK_TITLE_MAX,
  TEMPLATE_GONE,
  assigneeKinds,
  compareTemplateTasks,
  hireTaskKinds,
} from "./onboarding-template-model";
import {
  ONBOARDING_ALREADY_STARTED,
  ONBOARDING_NOT_ACTIVE,
  ONBOARDING_NOT_STARTED,
  ONBOARDING_SKIP_MAX,
  TASK_NOT_OPEN,
  TASK_NOT_YOURS,
  readiness,
  type Readiness,
  type TaskState,
} from "./onboarding-model";
import { NOTE_MAX } from "./hire-page-model";
import { discardCompanyFileTx } from "./onboarding-templates";
import { START_DATE_DAYS_BEFORE, addDays, daysBetween, startDateRange } from "./start-date";
import * as schema from "./schema";
import type { RoleStatus } from "./model";

/**
 * Epic 8 story 8.1 (AD-E8-1, AD-E8-2): the start date of a Hired application. One `onboarding` row per application,
 * created in the transaction that marks it Hired. Each operation takes an open transaction and checks no app-role
 * permission: callers reach them through `src/access/onboarding.ts` and `src/access/moves.ts`. A calendar date is a
 * `YYYY-MM-DD` string in the church's time zone, never a `Date`.
 */

const REQUIRED = "Enter the start date.";

function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** E08-REQ-01, 02: a real calendar date, required; the range is checked by `checkStartDateRange` against the clock. */
export const startDateField = z
  .string({ error: REQUIRED })
  .trim()
  .min(1, { error: REQUIRED })
  .refine(isRealDay, { error: "Enter the start date as a calendar date." });

/** E08-REQ-02: refuses a date outside the range; the message names the limits' meaning, not the limits. */
export function checkStartDateRange(startDate: string, now: Date = new Date()): void {
  const { min, max } = startDateRange(now);
  if (startDate < min || startDate > max) {
    throw new HiringInputError(
      "invalid_input",
      "Check the highlighted fields.",
      { startDate: `Choose a date from ${START_DATE_DAYS_BEFORE} days ago to a year from today.` },
    );
  }
}

/** E08-REQ-07: moving a start date needs a date and a reason. */
export const changeStartDateSchema = z.object({
  startDate: startDateField,
  reason: z
    .string({ error: "Enter a reason." })
    .trim()
    .min(1, { error: "Enter a reason." })
    .max(1000, { error: "Keep the reason under 1,000 characters." }),
});

/**
 * E08-REQ-01, AD-E8-1: creates the onboarding row for an application that was just marked Hired and records
 * `start_date_set` in the same transaction (E08-REQ-09). The caller has checked the hire.
 */
export async function createOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, startDate: string): Promise<void> {
  checkStartDateRange(startDate);
  await tx.insert(schema.onboarding).values({ id: uuidv7(), applicationId, startDate, createdBy: actorUserId });
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "start_date_set", fromValue: null, toValue: startDate });
}

export type StartDateChange = { applicationId: string; roleId: string; from: string; to: string; daysMoved: number; changed: boolean };

/**
 * E08-REQ-07, 09, 55, 56: moves a Hired application's start date, with a reason. History holds the old and new
 * dates. Unfinished due dates move with it once tasks exist (story 8.4 adds them; AD-E8-2). An unchanged date
 * records nothing. Works in any role status and under a legal hold; an archived application is refused by the caller.
 */
export async function changeStartDateTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  startDate: string,
  reason: string,
): Promise<StartDateChange | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ id: schema.onboarding.id, startDate: schema.onboarding.startDate, roleId: schema.application.roleId, outcome: schema.application.outcome })
    .from(schema.application)
    .leftJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(eq(schema.application.id, applicationId))
    .for("update", { of: schema.application });
  if (!row) return null;
  if (row.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has a start date.");
  if (!row.id || !row.startDate) {
    // Hired before story 8.1: no start date was ever asked for. Setting one creates the row.
    checkStartDateRange(startDate);
    await createOnboardingTx(tx, applicationId, actorUserId, startDate);
    return { applicationId, roleId: row.roleId, from: startDate, to: startDate, daysMoved: 0, changed: true };
  }
  const base = { applicationId, roleId: row.roleId, from: row.startDate, to: startDate, daysMoved: daysBetween(row.startDate, startDate) };
  if (row.startDate === startDate) return { ...base, changed: false };
  checkStartDateRange(startDate);
  const now = new Date();
  await tx.update(schema.onboarding).set({ startDate, updatedAt: now }).where(eq(schema.onboarding.id, row.id));
  // AD-E8-2: Open tasks move by the same number of days; Done and Skipped ones keep their dates.
  if (base.daysMoved !== 0) {
    await tx
      .update(schema.onboardingTask)
      .set({ dueDate: sql`(${schema.onboardingTask.dueDate} + ${base.daysMoved}::int)`, updatedAt: now })
      .where(and(eq(schema.onboardingTask.onboardingId, row.id), eq(schema.onboardingTask.state, "open")));
  }
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "start_date_changed", fromValue: row.startDate, toValue: startDate, reason });
  return { ...base, changed: true };
}

/** What the profile shows of an application's onboarding (story 8.1: the start date only). */
export type OnboardingSummary = { startDate: string; status: string };

export async function getOnboardingTx(tx: Tx, applicationId: string): Promise<OnboardingSummary | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ startDate: schema.onboarding.startDate, status: schema.onboarding.status })
    .from(schema.onboarding)
    .where(eq(schema.onboarding.applicationId, applicationId));
  return row ?? null;
}

/** E08-REQ-06: another Hired application of the same person. */
export type PriorHire = { roleId: string; roleTitle: string; hiredOn: string };

/** Everything the Hired dialog needs before it opens (E08-REQ-03, 04, 06). */
export type HirePrep = {
  /** E08-REQ-06: the person's earlier Hired application for another role, if any. */
  priorHire: PriorHire | null;
  roleId: string;
  roleTitle: string;
  roleStatus: RoleStatus;
  /** Applications still open in the role, this one included (E08-REQ-04: what a close-out would decline). */
  openCount: number;
  /** The range the date field accepts, in church time. */
  range: { min: string; max: string };
  /** Today in church time, as the field's starting hint. */
  today: string;
};

export async function hirePrepTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<HirePrep | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId, roleStatus: schema.role.status, roleTitle: schema.role.title })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const [prior] = await tx
    .select({ roleId: schema.role.id, roleTitle: schema.role.title, decidedAt: schema.application.decidedAt })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(and(eq(schema.application.personId, app.personId), eq(schema.application.outcome, "hired"), ne(schema.application.id, applicationId)))
    .orderBy(desc(schema.application.decidedAt))
    .limit(1);
  const open = await tx
    .select({ id: schema.application.id, outcome: schema.application.outcome })
    .from(schema.application)
    .where(eq(schema.application.roleId, app.roleId));
  return {
    priorHire: prior?.decidedAt ? { roleId: prior.roleId, roleTitle: prior.roleTitle, hiredOn: churchDate(prior.decidedAt) } : null,
    roleId: app.roleId,
    roleTitle: app.roleTitle,
    roleStatus: app.roleStatus,
    openCount: open.filter((r) => r.outcome === null).length,
    range: startDateRange(now),
    today: churchDate(now),
  };
}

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
export const startOnboardingSchema = z.object({ templateId: z.uuid({ error: "Choose a template." }) });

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
export const doneTaskSchema = z.object({ note: z.string().trim().max(ONBOARDING_SKIP_MAX, { error: `Keep the note under ${ONBOARDING_SKIP_MAX} characters.` }).nullish().transform((v) => v || null) });
/** E08-REQ-30: cancelling needs a reason. */
export const cancelOnboardingSchema = z.object({ reason: reasonOf("Enter a reason.") });

type LockedOnboarding = {
  id: string;
  applicationId: string;
  startDate: string;
  status: string;
  roleId: string;
  outcome: string | null;
  worksWithMinors: boolean;
  welcomeSentAt: Date | null;
};

async function lockOnboardingWhere(tx: Tx, where: ReturnType<typeof eq>): Promise<LockedOnboarding | null> {
  const [row] = await tx
    .select({
      id: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      status: schema.onboarding.status,
      roleId: schema.application.roleId,
      outcome: schema.application.outcome,
      worksWithMinors: schema.role.worksWithMinors,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(where)
    .for("update", { of: schema.onboarding });
  return row ?? null;
}

const lockByApplication = (tx: Tx, applicationId: string) =>
  applicationIdSchema.safeParse(applicationId).success ? lockOnboardingWhere(tx, eq(schema.onboarding.applicationId, applicationId)) : Promise.resolve(null);

/** The application a task belongs to; null for an unknown task. The access layer uses it for the archived check. */
export async function taskApplicationIdTx(tx: Tx, taskId: string): Promise<string | null> {
  if (!z.uuid().safeParse(taskId).success) return null;
  const [row] = await tx
    .select({ applicationId: schema.onboarding.applicationId })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .where(eq(schema.onboardingTask.id, taskId));
  return row?.applicationId ?? null;
}

async function lockByTask(tx: Tx, taskId: string): Promise<{ ob: LockedOnboarding; task: typeof schema.onboardingTask.$inferSelect } | null> {
  if (!z.uuid().safeParse(taskId).success) return null;
  const [ref] = await tx.select({ onboardingId: schema.onboardingTask.onboardingId }).from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  if (!ref) return null;
  const ob = await lockOnboardingWhere(tx, eq(schema.onboarding.id, ref.onboardingId));
  if (!ob) return null;
  const [task] = await tx.select().from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  return task ? { ob, task } : null;
}

function requireActive(ob: LockedOnboarding) {
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status === "not_started") throw new HiringInputError("onboarding_not_started", ONBOARDING_NOT_STARTED);
  if (ob.status !== "active") throw new HiringInputError("onboarding_not_active", ONBOARDING_NOT_ACTIVE);
}

export type OnboardingStarted = { applicationId: string; roleId: string; onboardingId: string; templateId: string; taskCount: number; leftOut: number };

export const BACKGROUND_CHECK_TITLE = "Background check";
/** A staff-owned template task with a title like this counts as the background check, so a second one is not added. */
const BACKGROUND_CHECK = /\bbackground[\s-]*check/i;
/** The new hire's own task never counts: someone on staff must be asked to confirm the check cleared. */
const isStaffCheck = (t: { title: string; assigneeKind: string }) => t.assigneeKind !== "new_hire" && BACKGROUND_CHECK.test(t.title);

/**
 * E08-REQ-22, 23, 24, AD-E8-2, AD-E8-3: copies the template's tasks onto the application, leaving out tasks whose
 * flags don't match the role, each due on the start date plus its due day. A second start is refused; a retired
 * or unknown template is refused. The copy keeps only `copied_from`; later template edits never change it.
 *
 * Hiring manager's decision of 2026-12-22: the background check is an onboarding task, not a hire gate. A role that
 * works with minors always gets one, due on or before the start date: the template's own staff task when it has one
 * (pulled back to the start date if it was due later), otherwise a "Background check" task for the hiring manager.
 */
export async function startOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, templateId: string): Promise<OnboardingStarted | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) {
    // No onboarding row: not hired, or hired before start dates were asked for (set one first).
    if (!applicationIdSchema.safeParse(applicationId).success) return null;
    const [app] = await tx.select({ outcome: schema.application.outcome }).from(schema.application).where(eq(schema.application.id, applicationId));
    if (!app) return null;
    if (app.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
    throw new HiringInputError("no_start_date", "Set the start date first (⋯ More → Set start date).");
  }
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status !== "not_started") throw new HiringInputError("onboarding_exists", ONBOARDING_ALREADY_STARTED);
  const [template] = await tx.select().from(schema.onboardingTemplate).where(eq(schema.onboardingTemplate.id, templateId));
  if (!template || template.retiredAt) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { templateId: TEMPLATE_GONE });
  const all = (await tx.select().from(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.templateId, templateId))).sort(compareTemplateTasks);
  const kept = all.filter((t) => !t.onlyIfMinors || ob.worksWithMinors);
  const addCheck = ob.worksWithMinors && !kept.some(isStaffCheck);
  const copies = kept.map((t) => ({
    copiedFrom: t.id as string | null,
    title: t.title,
    details: t.details,
    assigneeKind: t.assigneeKind,
    assigneeUserId: t.assigneeUserId,
    hireTaskKind: t.hireTaskKind,
    companyFileId: t.companyFileId,
    dueDay: ob.worksWithMinors && isStaffCheck(t) ? Math.min(t.dueDay, 0) : t.dueDay,
  }));
  if (addCheck) {
    copies.push({ copiedFrom: null, title: BACKGROUND_CHECK_TITLE, details: null, assigneeKind: "hiring_manager", assigneeUserId: null, hireTaskKind: null, companyFileId: null, dueDay: 0 });
  }
  if (copies.length === 0) {
    throw new HiringInputError("invalid_input", "Check the highlighted fields.", { templateId: "This template has no tasks that apply to this role. Choose another or add tasks in Settings → Onboarding." });
  }
  const now = new Date();
  await tx.insert(schema.onboardingTask).values(
    copies.map(({ dueDay, ...t }, i) => ({
      ...t,
      id: uuidv7(),
      onboardingId: ob.id,
      position: i,
      dueDate: addDays(ob.startDate, dueDay),
    })),
  );
  await tx.update(schema.onboarding).set({ status: "active", templateId, updatedAt: now }).where(eq(schema.onboarding.id, ob.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "onboarding_started", fromValue: null, toValue: templateId });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id, templateId, taskCount: copies.length, leftOut: all.length - kept.length };
}

async function assertAssignee(tx: Tx, input: ChecklistTaskInput) {
  if (input.assigneeKind !== "user" || !input.assigneeUserId) return;
  // Any active person, Staff included (story 20.3): they are shown this task and no more of hiring.
  const [u] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, input.assigneeUserId), eq(user.active, true)));
  if (!u) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { assigneeUserId: ASSIGNEE_GONE });
}

export type TaskChange = { applicationId: string; roleId: string; onboardingId: string; taskId: string; change: "added" | "edited" | "reassigned" | "done" | "skipped" };

async function assertFile(tx: Tx, fileId: string | null) {
  if (!fileId) return;
  const [file] = await tx.select({ id: schema.companyFile.id }).from(schema.companyFile).where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
  if (!file) throw new HiringInputError("invalid_input", FILE_GONE, { companyFileId: FILE_GONE });
}

/** E08-REQ-25: adds a task to this person's checklist only. */
export async function addTaskTx(tx: Tx, applicationId: string, _actorUserId: string, input: ChecklistTaskInput): Promise<TaskChange | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  requireActive(ob);
  await assertAssignee(tx, input);
  const companyFileId = input.hireTaskKind === "acknowledge" ? (input.companyFileId ?? null) : null;
  await assertFile(tx, companyFileId);
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${schema.onboardingTask.position}), -1) + 1` })
    .from(schema.onboardingTask)
    .where(eq(schema.onboardingTask.onboardingId, ob.id));
  const id = uuidv7();
  await tx.insert(schema.onboardingTask).values({
    id,
    onboardingId: ob.id,
    position: Number(next),
    title: input.title,
    details: input.details,
    assigneeKind: input.assigneeKind,
    assigneeUserId: input.assigneeUserId,
    hireTaskKind: input.hireTaskKind,
    companyFileId,
    dueDate: input.dueDate,
  });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId: id, change: "added" };
}

/** E08-REQ-25: edits or reassigns an Open task on this person's checklist; the template is untouched. */
export async function editTaskTx(tx: Tx, taskId: string, _actorUserId: string, input: ChecklistTaskInput): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  await assertAssignee(tx, input);
  // The attached file only makes sense for "Read and acknowledge".
  const companyFileId = input.hireTaskKind !== "acknowledge" ? null : input.companyFileId === undefined ? task.companyFileId : input.companyFileId;
  if (companyFileId !== task.companyFileId) await assertFile(tx, companyFileId);
  const reassigned = task.assigneeKind !== input.assigneeKind || task.assigneeUserId !== input.assigneeUserId;
  await tx
    .update(schema.onboardingTask)
    .set({
      title: input.title,
      details: input.details,
      assigneeKind: input.assigneeKind,
      assigneeUserId: input.assigneeUserId,
      hireTaskKind: input.hireTaskKind,
      companyFileId,
      dueDate: input.dueDate,
      updatedAt: new Date(),
    })
    .where(eq(schema.onboardingTask.id, taskId));
  // A file that was replaced or taken off is let go when nothing else uses it.
  if (task.companyFileId && task.companyFileId !== companyFileId) await discardCompanyFileTx(tx, task.companyFileId);
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: reassigned ? "reassigned" : "edited" };
}

/**
 * E08-REQ-25, 26: skips (removes) an Open task with a reason. The row stays, as Skipped, with who, when and why
 * (history carries the task id and the reason, never the title).
 */
export async function skipTaskTx(tx: Tx, taskId: string, actorUserId: string, reason: string): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "skipped", skipReason: reason, skippedAt: now, skippedBy: actorUserId, updatedAt: now })
    .where(eq(schema.onboardingTask.id, taskId));
  await appendHistoryTx(tx, { applicationId: ob.applicationId, actorUserId, kind: "onboarding_task_skipped", fromValue: null, toValue: null, reason, subjectId: taskId });
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: "skipped" };
}

/**
 * E08-REQ-26, 27: marks an Open task Done, with who and when. A staff task: its assignee or a user who manages
 * onboarding (`canManage`). A New hire task: only a user who manages onboarding, and only with a note ("done on
 * paper"); the new hire's own submission (story 8.6) writes its own `done_at` with no `done_by`.
 */
export async function markTaskDoneTx(tx: Tx, taskId: string, actorUserId: string, canManage: boolean, note: string | null): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  const isAssignee = task.assigneeKind === "user" && task.assigneeUserId === actorUserId;
  if (!canManage && !isAssignee) throw new NotPermittedError("task_not_yours", TASK_NOT_YOURS);
  if (task.assigneeKind === "new_hire" && !note) {
    throw new HiringInputError("invalid_input", "Check the highlighted fields.", { note: "Say why you are marking it done for them, for example: done on paper." });
  }
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "done", doneAt: now, doneBy: actorUserId, doneNote: task.assigneeKind === "new_hire" ? note : null, updatedAt: now })
    .where(eq(schema.onboardingTask.id, taskId));
  await appendHistoryTx(tx, { applicationId: ob.applicationId, actorUserId, kind: "onboarding_task_done", fromValue: null, toValue: null, reason: task.assigneeKind === "new_hire" ? note : null, subjectId: taskId });
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: "done" };
}

export type OnboardingCancelled = { applicationId: string; roleId: string; onboardingId: string };

/** E08-REQ-30: cancels an active onboarding with a reason. Tasks are kept; the welcome link and reminders (8.5, 8.7) stop. */
export async function cancelOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, reason: string): Promise<OnboardingCancelled | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  requireActive(ob);
  const now = new Date();
  await tx
    .update(schema.onboarding)
    .set({ status: "cancelled", cancelledAt: now, cancelledBy: actorUserId, cancelReason: reason, updatedAt: now })
    .where(eq(schema.onboarding.id, ob.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "onboarding_cancelled", fromValue: null, toValue: null, reason });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id };
}

export type TaskView = {
  id: string;
  title: string;
  details: string | null;
  assigneeKind: (typeof assigneeKinds)[number];
  assigneeUserId: string | null;
  /** "Hiring manager", "New hire" or the staff member's name. */
  assigneeName: string;
  hireTaskKind: (typeof hireTaskKinds)[number] | null;
  dueDate: string;
  state: TaskState;
  overdue: boolean;
  doneAt: Date | null;
  /** Null for a task the new hire finished themselves. */
  doneByName: string | null;
  doneNote: string | null;
  skipReason: string | null;
  skippedByName: string | null;
  /** The file to read, unless its copy was removed. */
  file: { id: string; fileName: string; byteSize: number } | null;
};

export type WelcomeDetails = {
  arrivalTime: string | null;
  place: string | null;
  contactUserId: string | null;
  contactName: string | null;
  bring: string | null;
  schedule: { time: string; title: string }[];
  note: string | null;
  noteFromUserId: string | null;
  noteFromName: string | null;
  buddyUserId: string | null;
  buddyName: string | null;
  supervisorUserId: string | null;
  supervisorName: string | null;
  sentAt: Date | null;
};

export type OnboardingView = {
  onboardingId: string;
  /** Story 8.5: the welcome details and when the welcome was last sent. */
  welcome: WelcomeDetails;
  /** The person's email address exists (Send welcome needs one). */
  hasEmail: boolean;
  startDate: string;
  status: "not_started" | "active" | "cancelled";
  templateName: string | null;
  cancel: { at: Date; byName: string | null; reason: string } | null;
  tasks: TaskView[];
  readiness: Readiness;
  today: string;
  /** For the Start dialog (managers, before it is started): active templates, and the Staff people each would give a task. */
  templates: { id: string; name: string; staffOwners: string[] }[];
  /** For the task dialog (managers): anyone active. `isStaff` has no part in hiring (story 20.3). */
  staff: { id: string; name: string; isStaff: boolean }[];
  /** For the first-day contact (managers): anyone active. */
  contacts: { id: string; name: string }[];
};

/** E08-REQ-28, 29, 31: the Onboarding section. `forManager` adds what only the dialogs need. */
export async function getOnboardingViewTx(tx: Tx, applicationId: string, forManager: boolean, now: Date = new Date()): Promise<OnboardingView | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [ob] = await tx
    .select({
      id: schema.onboarding.id,
      startDate: schema.onboarding.startDate,
      status: schema.onboarding.status,
      templateId: schema.onboarding.templateId,
      cancelledAt: schema.onboarding.cancelledAt,
      cancelledBy: schema.onboarding.cancelledBy,
      cancelReason: schema.onboarding.cancelReason,
      arrivalTime: schema.onboarding.arrivalTime,
      place: schema.onboarding.place,
      contactUserId: schema.onboarding.contactUserId,
      bring: schema.onboarding.bring,
      schedule: schema.onboarding.schedule,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      note: schema.onboarding.note,
      noteFromUserId: schema.onboarding.noteFromUserId,
      buddyUserId: schema.onboarding.buddyUserId,
      supervisorUserId: schema.onboarding.supervisorUserId,
      email: person.email,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.onboarding.applicationId, applicationId));
  if (!ob) return null;
  const rows = await tx
    .select()
    .from(schema.onboardingTask)
    .where(eq(schema.onboardingTask.onboardingId, ob.id))
    .orderBy(asc(schema.onboardingTask.dueDate), asc(schema.onboardingTask.position));
  const userIds = new Set<string>();
  for (const r of rows) for (const id of [r.assigneeUserId, r.doneBy, r.skippedBy]) if (id) userIds.add(id);
  if (ob.cancelledBy) userIds.add(ob.cancelledBy);
  for (const id of [ob.contactUserId, ob.noteFromUserId, ob.buddyUserId, ob.supervisorUserId]) if (id) userIds.add(id);
  const names = new Map(
    userIds.size ? (await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, [...userIds]))).map((u) => [u.id, u.name] as const) : [],
  );
  const fileIds = rows.flatMap((r) => r.companyFileId ?? []);
  const files = new Map(
    fileIds.length
      ? (
          await tx
            .select({ id: schema.companyFile.id, fileName: schema.companyFile.fileName, byteSize: schema.companyFile.byteSize })
            .from(schema.companyFile)
            .where(and(inArray(schema.companyFile.id, fileIds), isNull(schema.companyFile.removedAt)))
        ).map((f) => [f.id, f] as const)
      : [],
  );
  const today = churchDate(now);
  const tasks: TaskView[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    details: r.details,
    assigneeKind: r.assigneeKind,
    assigneeUserId: r.assigneeUserId,
    assigneeName: r.assigneeKind === "new_hire" ? "New hire" : r.assigneeKind === "hiring_manager" ? "Hiring manager" : (names.get(r.assigneeUserId ?? "") ?? "Staff member"),
    hireTaskKind: r.hireTaskKind,
    dueDate: r.dueDate,
    state: r.state as TaskState,
    overdue: r.state === "open" && r.dueDate < today,
    doneAt: r.doneAt,
    doneByName: r.doneBy ? (names.get(r.doneBy) ?? null) : null,
    doneNote: r.doneNote,
    skipReason: r.skipReason,
    skippedByName: r.skippedBy ? (names.get(r.skippedBy) ?? null) : null,
    file: files.get(r.companyFileId ?? "") ?? null,
  }));
  let templateName: string | null = null;
  if (ob.templateId) {
    const [t] = await tx.select({ name: schema.onboardingTemplate.name }).from(schema.onboardingTemplate).where(eq(schema.onboardingTemplate.id, ob.templateId));
    templateName = t?.name ?? null;
  }
  const active =
    forManager && ob.status === "not_started"
      ? await tx
          .select({ id: schema.onboardingTemplate.id, name: schema.onboardingTemplate.name })
          .from(schema.onboardingTemplate)
          .where(sql`${schema.onboardingTemplate.retiredAt} is null`)
          .orderBy(asc(schema.onboardingTemplate.name))
      : [];
  // Story 20.3: starting from a template can give a Staff person a task, so the dialog names them.
  const owned = active.length
    ? await tx
        .select({ templateId: schema.onboardingTemplateTask.templateId, onlyIfMinors: schema.onboardingTemplateTask.onlyIfMinors, name: user.name, worksWithMinors: schema.role.worksWithMinors })
        .from(schema.onboardingTemplateTask)
        .innerJoin(user, and(eq(user.id, schema.onboardingTemplateTask.assigneeUserId), whoSeesOnlyTasks(), eq(user.active, true)))
        .innerJoin(schema.application, eq(schema.application.id, applicationId))
        .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
        .where(inArray(schema.onboardingTemplateTask.templateId, active.map((t) => t.id)))
        .orderBy(asc(user.name))
    : [];
  const templates = active.map((t) => ({
    ...t,
    staffOwners: [...new Set(owned.filter((o) => o.templateId === t.id && (!o.onlyIfMinors || o.worksWithMinors)).map((o) => o.name))],
  }));
  const everyone =
    forManager && ob.status !== "cancelled"
      ? await tx.select({ id: user.id, name: user.name, ...accessColumns }).from(user).where(eq(user.active, true)).orderBy(asc(user.name))
      : [];
  const contacts = everyone.map(({ id, name }) => ({ id, name }));
  const staff = everyone.map((p) => ({ id: p.id, name: p.name, isStaff: seesOnlyTasks(p) }));
  return {
    onboardingId: ob.id,
    welcome: {
      arrivalTime: ob.arrivalTime ? ob.arrivalTime.slice(0, 5) : null,
      place: ob.place,
      contactUserId: ob.contactUserId,
      contactName: ob.contactUserId ? (names.get(ob.contactUserId) ?? null) : null,
      bring: ob.bring,
      schedule: ob.schedule,
      note: ob.note,
      noteFromUserId: ob.noteFromUserId,
      noteFromName: ob.noteFromUserId ? (names.get(ob.noteFromUserId) ?? null) : null,
      buddyUserId: ob.buddyUserId,
      buddyName: ob.buddyUserId ? (names.get(ob.buddyUserId) ?? null) : null,
      supervisorUserId: ob.supervisorUserId,
      supervisorName: ob.supervisorUserId ? (names.get(ob.supervisorUserId) ?? null) : null,
      sentAt: ob.welcomeSentAt,
    },
    hasEmail: Boolean(ob.email),
    startDate: ob.startDate,
    status: ob.status as OnboardingView["status"],
    templateName,
    cancel: ob.cancelledAt && ob.cancelReason ? { at: ob.cancelledAt, byName: ob.cancelledBy ? (names.get(ob.cancelledBy) ?? null) : null, reason: ob.cancelReason } : null,
    tasks,
    readiness: readiness(tasks, ob.startDate),
    today,
    templates,
    staff,
    contacts,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Story 8.5: the welcome details (E08-REQ-33) and what Send welcome needs.
// ---------------------------------------------------------------------------------------------------------------------

export const PLACE_MAX = 300;
export const BRING_MAX = 1000;
export const SCHEDULE_MAX = 10;
export const SCHEDULE_TITLE_MAX = 120;

const TIME = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a time like 9:00." });
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const staffPick = z.preprocess(emptyToNull, z.uuid({ error: "Choose a staff member." }).nullish()).transform((v) => v ?? null);

/** E08-REQ-33: arrival time, place, contact person, what to bring and up to 10 schedule items. Every part is optional. */
export const welcomeDetailsSchema = z.object({
  arrivalTime: z.preprocess(emptyToNull, TIME.nullish()).transform((v) => v ?? null),
  place: z
    .string()
    .trim()
    .max(PLACE_MAX, { error: `Keep the place to ${PLACE_MAX} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  contactUserId: staffPick,
  note: z
    .string()
    .trim()
    .max(NOTE_MAX, { error: `Keep the note to ${NOTE_MAX} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  noteFromUserId: staffPick,
  buddyUserId: staffPick,
  supervisorUserId: staffPick,
  bring: z
    .string()
    .trim()
    .max(BRING_MAX, { error: `Keep this to ${BRING_MAX.toLocaleString("en-US")} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  schedule: z
    .array(
      z.object({
        time: TIME,
        title: z
          .string({ error: "Enter a title." })
          .trim()
          .min(1, { error: "Enter a title." })
          .max(SCHEDULE_TITLE_MAX, { error: `Keep the title to ${SCHEDULE_TITLE_MAX} characters or fewer.` })
          .refine((v) => !/[\r\n]/.test(v), { error: "Keep the title on one line." }),
      }),
      { error: "Check the schedule." },
    )
    .max(SCHEDULE_MAX, { error: `Add at most ${SCHEDULE_MAX} items.` })
    .default([]),
}).superRefine((w, ctx) => {
  if (w.note && !w.noteFromUserId) ctx.addIssue({ code: "custom", path: ["noteFromUserId"], message: "Choose who the note is from." });
});
export type WelcomeDetailsInput = z.output<typeof welcomeDetailsSchema>;

export type WelcomeSaved = { applicationId: string; roleId: string; onboardingId: string };

/** The welcome can be edited and sent while the onboarding is not cancelled (any role status, E08-REQ-56). */
async function lockForWelcome(tx: Tx, applicationId: string): Promise<LockedOnboarding | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status === "cancelled") throw new HiringInputError("onboarding_not_active", ONBOARDING_NOT_ACTIVE);
  return ob;
}

/** E08-REQ-33: keeps the welcome details. Schedule items are kept in time order. */
export async function saveWelcomeDetailsTx(tx: Tx, applicationId: string, _actorUserId: string, input: WelcomeDetailsInput): Promise<WelcomeSaved | null> {
  const ob = await lockForWelcome(tx, applicationId);
  if (!ob) return null;
  const { contactUserId, noteFromUserId, buddyUserId, supervisorUserId } = input;
  for (const [field, id] of Object.entries({ contactUserId, noteFromUserId, buddyUserId, supervisorUserId })) {
    if (!id) continue;
    const [u] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, id), eq(user.active, true)));
    if (!u) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { [field]: ASSIGNEE_GONE });
  }
  const schedule = [...input.schedule].sort((a, b) => a.time.localeCompare(b.time));
  await tx
    .update(schema.onboarding)
    .set({ arrivalTime: input.arrivalTime, place: input.place, contactUserId, bring: input.bring, schedule, note: input.note, noteFromUserId, buddyUserId, supervisorUserId, updatedAt: new Date() })
    .where(eq(schema.onboarding.id, ob.id));
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id };
}

export type WelcomeSendContext = { onboardingId: string; welcomeSentAt: Date | null; roleId: string; roleTitle: string; personName: string; startDate: string; senderName: string };

/** What the Welcome email is filled from. Refuses a cancelled or missing onboarding. Null for an unknown application. */
export async function welcomeSendContextTx(tx: Tx, applicationId: string, senderUserId: string): Promise<WelcomeSendContext | null> {
  const ob = await lockForWelcome(tx, applicationId);
  if (!ob) return null;
  const [row] = await tx
    .select({ roleTitle: schema.role.title, personName: person.name })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  const [sender] = await tx.select({ name: user.name }).from(user).where(eq(user.id, senderUserId));
  return { onboardingId: ob.id, welcomeSentAt: ob.welcomeSentAt, roleId: ob.roleId, roleTitle: row.roleTitle, personName: row.personName, startDate: ob.startDate, senderName: sender?.name ?? "" };
}

/** Records that the welcome went out (the message itself is recorded by comms). */
export async function markWelcomeSentTx(tx: Tx, onboardingId: string, at: Date = new Date()): Promise<void> {
  await tx.update(schema.onboarding).set({ welcomeSentAt: at, updatedAt: at }).where(eq(schema.onboarding.id, onboardingId));
}
