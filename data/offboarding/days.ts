/**
 * Stories 26.4 and 26.6: when each step of an offboarding is due, and the order they are drawn in. Nothing here reads or
 * writes; the days follow the last day, so moving it moves every step still open.
 */

import { addDays } from "@/data/hiring/start-date";
import type { StepMark, StepPart, StepWho } from "./step-kinds";

export type Dated = { part: StepPart; who: StepWho; mark: StepMark | null; takesBack: string | null; possessionId?: string | null };
export type Run = { startedOn: string; lastDay: string; sameDay: boolean };

/** Three months on, kept to the end of a shorter month. */
export function threeMonthsAfter(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + 3, 0)).getUTCDate();
  return new Date(Date.UTC(y, m + 2, Math.min(d, last))).toISOString().slice(0, 10);
}

export const groupKeys = ["right_now", "then_today", "this_week", "know", "collect", "turn_off", "week_after", "later"] as const;
export type GroupKey = (typeof groupKeys)[number];

/** Which block a step is drawn in. */
export function groupOf(step: Dated, run: Run): GroupKey {
  if (!run.sameDay) return step.part;
  if (step.mark === "portal_access" || step.mark === "email") return "right_now";
  if (step.part === "later") return "later";
  if (step.part === "turn_off" || (step.part === "collect" && (step.takesBack || step.possessionId))) return "then_today";
  return "this_week";
}

export function dueDay(step: Dated, run: Run): string {
  if (step.part === "later") return threeMonthsAfter(run.lastDay);
  if (run.sameDay) {
    const group = groupOf(step, run);
    if (group !== "this_week") return run.lastDay;
    // The first part's steps are due tomorrow; the leaver's own, such as moving files, with the rest of the week.
    return addDays(run.lastDay, step.part === "know" && step.who !== "leaver" ? 1 : 7);
  }
  if (step.part === "week_after") return addDays(run.lastDay, 7);
  // Their own steps in the first part, such as moving files, are for the last day.
  if (step.part !== "know" || step.who === "leaver") return run.lastDay;
  const soon = addDays(run.startedOn, 3);
  return soon < run.lastDay ? soon : run.lastDay;
}

/** The blocks in the order drawn, those with nothing in them left out. */
export function groupsOf(run: Run): { key: GroupKey; title: string; tab: string; hint: string | null }[] {
  if (run.sameDay) {
    return [
      { key: "right_now", title: "Right now", tab: "Right now", hint: "These two first. Everything else can wait." },
      { key: "then_today", title: "Then today", tab: "Then today", hint: null },
      { key: "this_week", title: "This week", tab: "This week", hint: null },
      { key: "later", title: "Three months later", tab: "Three months later", hint: null },
    ];
  }
  return [
    { key: "know", title: "As soon as you know", tab: "As soon as you know", hint: null },
    { key: "collect", title: "Last day: collect", tab: "Collect", hint: "What we gave them. Tick each thing when it is back." },
    { key: "turn_off", title: "Last day: turn off", tab: "Turn off", hint: "Top to bottom. Email first." },
    { key: "week_after", title: "The week after", tab: "Week after", hint: null },
    { key: "later", title: "Three months later", tab: "Three months later", hint: null },
  ];
}
