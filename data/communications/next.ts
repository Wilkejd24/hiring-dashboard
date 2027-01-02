import { monthDay, WEEKDAY_NAMES, weekdayOf } from "./days";
import type { DesignStep } from "./design";
import type { JobKind } from "./request";

/** Stories 22.8 and 22.10: what is still to make, soonest first. What goes out is got ready on This week. Pure. */

type Job = { id: string; requestId: string; itemId: string | null; kind: JobKind; what: string; ownerId: string; owner: string; dueOn: string | null; step: DesignStep | null };

export type NextRow = {
  key: string;
  href: string;
  title: string;
  what: string;
  ownerId: string;
  owner: string;
  /** Null: nobody set one. */
  day: string | null;
};

const TO_DO: Record<JobKind, string> = { design: "Send the design", print: "Print it", signup: "Make the sign-up", video: "Make the video", web: "Change the website", event: "Meet about it", other: "Something else to make" };

/** With the design team, and nothing here to do about it. */
export const isAway = (j: Pick<Job, "step">) => j.step?.state === "with_design" && j.step.facts !== "wrong";

const byDay = (a: NextRow, b: NextRow) => (a.day ?? "9").localeCompare(b.day ?? "9");

export function toMake(jobs: readonly Job[]): NextRow[] {
  return jobs
    .filter((j) => !isAway(j))
    .map((j): NextRow => ({ key: j.id, href: `/communications/requests/${j.requestId}`, title: j.what, what: j.step?.facts === "wrong" ? "Something is wrong on the draft" : TO_DO[j.kind], ownerId: j.ownerId, owner: j.owner, day: j.step ? j.step.day : j.dueOn }))
    .sort(byDay);
}

/** A day beside something to do: late in days, then the weekday, then the date. */
export function dayWords(day: string | null, today: string): { words: string; tone: "danger" | "warning" | "neutral" } {
  if (day === null) return { words: "No day set", tone: "neutral" };
  const left = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (left < 0) return { words: left === -1 ? "1 day late" : `${-left} days late`, tone: "danger" };
  return { words: left === 0 ? "Today" : left < 7 ? WEEKDAY_NAMES[weekdayOf(day)]! : monthDay(day), tone: left <= 2 ? "warning" : "neutral" };
}
