import { addDays, WEEKDAY_NAMES, weekdayOf } from "./days";
import type { PlaceDesign } from "./design";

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

export type Tone = "success" | "warning" | "neutral" | "design";

/** The chip for a place: ready first, then late, then where its design is, then when it is due. */
export function placeChip(state: "to_do" | "ready", due: Due, today: string, design?: PlaceDesign | null): { words: string; tone: Tone } {
  if (state === "ready") return { words: "Ready", tone: "success" };
  if (due.kind !== "late" && design) {
    // A design step whose day has passed: not sent in time, no draft when due, or not approved.
    if (design.late) return { words: "Design late", tone: "warning" };
    if (design.state === "with_design") return { words: "With design", tone: "design" };
    if (design.state === "draft_back") return { words: "Draft back", tone: "design" };
  }
  return { words: dueWords(due, today), tone: due.kind === "later" ? "neutral" : "warning" };
}
