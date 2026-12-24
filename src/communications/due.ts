import { addDays, WEEKDAY_NAMES, weekdayOf } from "./days";

/**
 * Story 22.2: when something not ready is due, the same words everywhere. Late only once its day has passed; within two
 * days it says which day, in the same amber. On a place with several days the next one still ahead decides.
 */
export type Due = { kind: "late" } | { kind: "soon"; day: string } | { kind: "later" };

export const nextAhead = (days: readonly string[], today: string): string | null => days.filter((d) => d >= today).sort()[0] ?? null;

/** `next`: the next day still ahead, or null when all have passed. */
export function dueOf(next: string | null, today: string): Due {
  if (next === null) return { kind: "late" };
  return next <= addDays(today, 2) ? { kind: "soon", day: next } : { kind: "later" };
}

export function dueWords(due: Due, today: string): string {
  if (due.kind === "late") return "Late";
  if (due.kind === "later") return "To do";
  return due.day === today ? "Due today" : `Due ${WEEKDAY_NAMES[weekdayOf(due.day)]}`;
}

/** The chip for a place: its state first, then when it is due. */
export function placeChip(state: "to_do" | "ready", due: Due, today: string): { words: string; tone: "success" | "warning" | "neutral" } {
  if (state === "ready") return { words: "Ready", tone: "success" };
  return { words: dueWords(due, today), tone: due.kind === "later" ? "neutral" : "warning" };
}
