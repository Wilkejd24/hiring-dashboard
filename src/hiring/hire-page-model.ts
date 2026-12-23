import { daysBetween } from "./start-date";

/** Story 20.1: the pure rules of the new hire's page and the limits of its text fields. Safe for client components. */

export const NOTE_MAX = 600;
export const GOOD_TO_KNOW_MAX = 6;
export const QUESTION_MAX = 100;
export const ANSWER_MAX = 600;

export type GoodToKnowItem = { question: string; answer: string };

/** "6 days to go", "Tomorrow", "Today", then nothing. Both days are church dates (`YYYY-MM-DD`). */
export function countdownLabel(today: string, startDate: string): string | null {
  const days = daysBetween(today, startDate);
  if (days > 1) return `${days} days to go`;
  if (days === 1) return "Tomorrow";
  return days === 0 ? "Today" : null;
}

/** What the hire is told about a task they can't do yet, on its page and when a tick is refused. */
export const TASK_NOT_READY = "We're still getting this ready. We'll let you know when it's here.";

/** A read-and-sign task with no file and no written instructions has nothing to read, so it can't be ticked. */
export function nothingToRead(task: { kind: string | null; hasFile: boolean; details: string | null }): boolean {
  return task.kind === "acknowledge" && !task.hasFile && !task.details?.trim();
}

/** The open task with the earliest due date. `tasks` come in due-date, then checklist, order. */
export function nextTask<T extends { state: string; notReady?: boolean }>(tasks: T[]): T | null {
  return tasks.find((t) => t.state === "open" && !t.notReady) ?? null;
}

const START_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

/** `2027-01-18` as "Monday, January 18". */
export function formatStartDay(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(t) ? day : START_DAY.format(new Date(t));
}

/** `13:30` as "1:30 PM". Only for a real `HH:MM`; anything else is returned as it is. */
export function formatClock(time: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) return time;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
