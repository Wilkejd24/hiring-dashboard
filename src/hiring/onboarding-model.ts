/**
 * Epic 8 story 8.4 (E08-REQ-26, 28, 29): the pure rules of an onboarding checklist, free of database imports so the
 * profile's client components and the server share them. Dates are church-time `YYYY-MM-DD` strings (AD-E8-2).
 */

export const taskStates = ["open", "done", "skipped"] as const;
export type TaskState = (typeof taskStates)[number];

export const TASK_STATE_LABELS: Record<TaskState, string> = { open: "Open", done: "Done", skipped: "Skipped" };

export type ReadinessTask = { state: TaskState; dueDate: string };

export type Readiness = {
  /** Tasks not skipped. */
  total: number;
  done: number;
  /** E08-REQ-29 (OKR-4): every task due on or before the start date is Done or Skipped. */
  ready: boolean;
  /** Tasks due on or before the start date that are still Open. */
  openByStart: number;
};

export function readiness(tasks: readonly ReadinessTask[], startDate: string): Readiness {
  const counted = tasks.filter((t) => t.state !== "skipped");
  const openByStart = tasks.filter((t) => t.state === "open" && t.dueDate <= startDate).length;
  return { total: counted.length, done: counted.filter((t) => t.state === "done").length, ready: openByStart === 0, openByStart };
}

/** "3 of 8 done · Not ready". */
export function readinessText(r: Readiness): string {
  return `${r.done} of ${r.total} done · ${r.ready ? "Ready" : "Not ready"}`;
}

/** E08-REQ-28: an Open task is overdue the day after its due date. */
export function isOverdue(task: ReadinessTask, today: string): boolean {
  return task.state === "open" && task.dueDate < today;
}

export const ONBOARDING_SKIP_MAX = 500;
export const ONBOARDING_NOT_STARTED = "Onboarding hasn't been started for this person.";
export const ONBOARDING_ALREADY_STARTED = "Onboarding was already started for this person.";
export const ONBOARDING_NOT_ACTIVE = "Onboarding isn't active for this person.";
export const TASK_NOT_OPEN = "This task is already finished. Reload the page.";
export const TASK_NOT_YOURS = "Only the person this task is assigned to, or a hiring manager, can mark it done.";
