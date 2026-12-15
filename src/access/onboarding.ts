import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { applicationIdSchema } from "@/src/hiring/candidates";
import {
  addTaskTx,
  cancelOnboardingSchema,
  cancelOnboardingTx,
  changeStartDateSchema,
  changeStartDateTx,
  checklistTaskSchema,
  doneTaskSchema,
  editTaskTx,
  getOnboardingTx,
  getOnboardingViewTx,
  hirePrepTx,
  markTaskDoneTx,
  skipTaskSchema,
  skipTaskTx,
  startOnboardingSchema,
  startOnboardingTx,
  taskApplicationIdTx,
  type HirePrep,
  type OnboardingCancelled,
  type OnboardingStarted,
  type OnboardingSummary,
  type OnboardingView,
  type StartDateChange,
  type TaskChange,
} from "@/src/hiring/onboarding";
import type { Permission } from "@/src/identity/permissions";
import { can } from "@/src/identity/permissions";
import type * as z from "zod";
import type { Tx } from "@/src/platform/db";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Onboarding through the data access layer (Epic 8, AD-4, INV-9). Story 8.1 holds the start date; stories 8.4 to 8.7
 * add the checklist, the welcome and the new hire's details here. Audit details hold ids, enums and counts only.
 * Changes need `onboarding.manage` (hiring manager and admin); interviewers read the section and may tick a task assigned to them.
 */

const CHANGE_ACTION = "onboarding.start_date_changed";

/**
 * E08-REQ-03, 04, 06: what the Hired dialog needs: the minors check, an earlier hire of the same person, the role's
 * status and how many applications a close-out would decline. A read for a user who may move applications; it
 * records no event of its own (the profile's `application.viewed` covers the view).
 */
export async function getHirePrep(actor: Actor | null, applicationId: string): Promise<ActionResult<HirePrep>> {
  const refused = await permissionFirst<HirePrep>(actor, "application.move", "application.viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const prep = await getDb().transaction((tx) => hirePrepTx(tx, applicationId));
  return prep ? ok(prep) : fail("not_found", APPLICATION_NOT_FOUND);
}

/**
 * E08-REQ-08: the start date the profile header shows. Needs `candidate.view`; no event of its own (the profile's
 * `application.viewed` covers the view). Null when the application has no onboarding.
 */
export async function getOnboardingSummary(actor: Actor | null, applicationId: string): Promise<OnboardingSummary | null> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => getOnboardingTx(tx, applicationId));
}

/**
 * E08-REQ-07, 09, 55, 56: moves a Hired application's start date, with a reason. Event
 * `onboarding.start_date_changed` with `{applicationId, daysMoved}`; the same date records nothing. An archived
 * application is refused; a legal hold and the role's status do not matter.
 */
export async function changeStartDate(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; startDate: string }>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ changed: boolean; startDate: string }>(actor, "onboarding.manage", CHANGE_ACTION, record);
  if (refused) return refused;
  const parsed = changeStartDateSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let same: StartDateChange | null = null;
    const done = await withAccess<StartDateChange | null>(
      actor,
      { permission: "onboarding.manage", action: CHANGE_ACTION, record, details: (r) => ({ applicationId: r.applicationId, daysMoved: r.daysMoved }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const r = await changeStartDateTx(tx, applicationId, a.userId, parsed.data.startDate, parsed.data.reason);
        if (r && !r.changed) {
          same = r;
          return null;
        }
        return r;
      },
    );
    const value: StartDateChange | null = done ?? same;
    return value ? ok({ changed: value.changed, startDate: value.to }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E08-REQ-28, 31: the Onboarding section. `candidate.view` (interviewers too, read-only); managers also get the
 * templates and staff the dialogs need. No event of its own: the profile's `application.viewed` covers the view.
 */
export async function getOnboarding(actor: Actor | null, applicationId: string): Promise<OnboardingView | null> {
  const a = await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  const manage = a.kind === "user" && can(a.appRole, "onboarding.manage");
  return getDb().transaction((tx) => getOnboardingViewTx(tx, applicationId, manage));
}

/**
 * One change to an onboarding: permission first (a refusal is recorded), then validation, then the change inside the
 * access transaction. An archived application is refused (E08-REQ-55); a legal hold, the role's status and the
 * start date do not matter (E08-REQ-55, 56).
 */
async function change<R, I, T>(
  actor: Actor | null,
  opts: {
    permission: Permission;
    action: string;
    record: { type: string; id: string };
    schema: z.ZodType<I>;
    input: unknown;
    run: (tx: Tx, input: I, userId: string, canManage: boolean) => Promise<R | null>;
    applicationId: (tx: Tx) => Promise<string | null>;
    details: (r: R) => Record<string, unknown>;
    result: (r: R) => T;
  },
): Promise<ActionResult<T>> {
  const refused = await permissionFirst<T>(actor, opts.permission, opts.action, opts.record);
  if (refused) return refused;
  const parsed = opts.schema.safeParse(opts.input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const done = await withAccess<R | null>(
      actor,
      { permission: opts.permission, action: opts.action, record: opts.record, details: opts.details },
      async (tx, a) => {
        const applicationId = await opts.applicationId(tx);
        if (!applicationId) return null;
        await assertNotArchivedTx(tx, applicationId);
        return opts.run(tx, parsed.data, a.userId, can(a.appRole, "onboarding.manage"));
      },
    );
    return done ? ok(opts.result(done)) : fail("not_found", ONBOARDING_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

const ONBOARDING_NOT_FOUND = "This onboarding isn't available. Reload the page.";
const forApplication = (applicationId: string) => async () => (applicationIdSchema.safeParse(applicationId).success ? applicationId : null);
const forTask = (taskId: string) => (tx: Tx) => taskApplicationIdTx(tx, taskId);
const taskDetails = (r: TaskChange) => ({ onboardingId: r.onboardingId, taskId: r.taskId, change: r.change });

/** E08-REQ-22..24: Start onboarding from a template. Event `onboarding.started` (`applicationId`, `templateId`, `taskCount`, `leftOut`). */
export function startOnboarding(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ taskCount: number; leftOut: number }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.started",
    record: { type: "application", id: applicationId },
    schema: startOnboardingSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => startOnboardingTx(tx, applicationId, userId, i.templateId),
    details: (r: OnboardingStarted) => ({ applicationId: r.applicationId, templateId: r.templateId, taskCount: r.taskCount, leftOut: r.leftOut }),
    result: (r) => ({ taskCount: r.taskCount, leftOut: r.leftOut }),
  });
}

/** E08-REQ-25: adds a task to one person's checklist. Event `onboarding.task.updated` (`change: "added"`). */
export function addOnboardingTask(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "application", id: applicationId },
    schema: checklistTaskSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => addTaskTx(tx, applicationId, userId, i),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-25: edits or reassigns one task. Event `onboarding.task.updated` (`change: "edited" | "reassigned"`). */
export function editOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: checklistTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId) => editTaskTx(tx, taskId, userId, i),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-25, 26: skips (removes) one task with a reason; it stays on the list as Skipped. Event `onboarding.task.updated` (`change: "skipped"`). */
export function skipOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: skipTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId) => skipTaskTx(tx, taskId, userId, i.reason),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/**
 * E08-REQ-26, 27: marks one task Done. Allowed to any viewer for the permission check; the rule (the assignee, or
 * a user with `onboarding.manage`; a New hire task needs a manager and a note) is the domain's. Event
 * `onboarding.task.updated` (`change: "done"`).
 */
export function completeOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "candidate.view",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: doneTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId, canManage) => markTaskDoneTx(tx, taskId, userId, canManage, i.note),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-30: cancels onboarding with a reason; tasks are kept. Event `onboarding.cancelled`. */
export function cancelOnboarding(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ cancelled: true }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.cancelled",
    record: { type: "application", id: applicationId },
    schema: cancelOnboardingSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => cancelOnboardingTx(tx, applicationId, userId, i.reason),
    details: (r: OnboardingCancelled) => ({ applicationId: r.applicationId, onboardingId: r.onboardingId }),
    result: () => ({ cancelled: true as const }),
  });
}
