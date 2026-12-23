/**
 * Epic 8 story 8.4 (E08-REQ-26, 28, 29): the pure rules of an onboarding checklist, free of database imports so the
 * profile's client components and the server share them. Dates are church-time `YYYY-MM-DD` strings (AD-E8-2).
 */

import { addDays, daysBetween } from "./start-date";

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

// Story 20.2: the staff's list and person page. Phases are worked out from the dates, never stored.

export const PHASES = [
  { key: "before", label: "Before day one" },
  { key: "first_day", label: "First day" },
  { key: "first_week", label: "First week" },
  { key: "first_90", label: "First 90 days" },
] as const;
export type PhaseKey = (typeof PHASES)[number]["key"];

/** A due date's phase against the start date: before it, on it, 1 to 7 days after, or later. */
export function phaseOf(day: string, startDate: string): PhaseKey {
  const after = daysBetween(startDate, day);
  return after < 0 ? "before" : after === 0 ? "first_day" : after <= 7 ? "first_week" : "first_90";
}

/** People this many days past their start are Finished, whatever is left. */
export const FINISHED_AFTER_DAYS = 90;

/** More than 90 days past the start, or every task done (or skipped) once the start date has passed. */
export function isFinished(startDate: string, states: readonly TaskState[], today: string): boolean {
  const after = daysBetween(startDate, today);
  if (after > FINISHED_AFTER_DAYS) return true;
  return after > 0 && states.length > 0 && !states.includes("open");
}

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric" });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** "January 4", with the year when it isn't this year. */
export function monthDayWords(day: string, today: string): string {
  return (day.slice(0, 4) === today.slice(0, 4) ? MONTH_DAY : MONTH_DAY_YEAR).format(asDate(day));
}

/** "today", "tomorrow", "yesterday", "Thursday" (within six days ahead) or "January 4". */
export function dayWords(day: string, today: string): string {
  const ahead = daysBetween(today, day);
  if (ahead === 0) return "today";
  if (ahead === 1) return "tomorrow";
  if (ahead === -1) return "yesterday";
  return ahead > 1 && day <= addDays(today, 6) ? WEEKDAY.format(asDate(day)) : monthDayWords(day, today);
}

/** The chip on an open task: "Late", or how soon it is due within a week ("Today", "2 days"). */
export function dueChip(task: ReadinessTask, today: string): { text: string; late: boolean } | null {
  if (task.state !== "open") return null;
  if (isOverdue(task, today)) return { text: "Late", late: true };
  const ahead = daysBetween(today, task.dueDate);
  if (ahead > 7) return null;
  return { text: ahead === 0 ? "Today" : ahead === 1 ? "1 day" : `${ahead} days`, late: false };
}

const WEEKDAY_MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

/** "Monday, January 18", with the year when it isn't this year. */
export function longDayWords(day: string, today: string): string {
  const words = WEEKDAY_MONTH_DAY.format(asDate(day));
  return day.slice(0, 4) === today.slice(0, 4) ? words : `${words}, ${day.slice(0, 4)}`;
}
