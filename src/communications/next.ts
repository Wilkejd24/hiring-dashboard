import { addDays, monthDay, WEEKDAY_NAMES, weekdayOf } from "./days";
import type { DesignStep } from "./design";
import type { JobKind } from "./request";
import type { PlaceJob } from "./work";

/**
 * Story 22.8: what to do next, over everything asked for and everything on the plan. Work that is late or due within a
 * week each has a line; of anything further off only the next step shows, with how many come after it. Pure.
 */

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
  /** More steps of the same thing, later than a week from now. */
  more: number;
  /** A place on the plan, which can be marked ready from the list. */
  place: { id: string; version: number } | null;
};

const TO_DO: Record<JobKind, string> = { design: "Send the design", signup: "Make the sign-up", video: "Make the video", other: "Something else to make" };

/** With the design team, and nothing here to do about it. */
export const isAway = (j: Pick<Job, "step">) => j.step?.state === "with_design" && j.step.facts !== "wrong";

const byDay = (a: NextRow, b: NextRow) => (a.day ?? "9").localeCompare(b.day ?? "9");

export function nextToDo(places: readonly PlaceJob[], jobs: readonly Job[], today: string): NextRow[] {
  const all = [
    ...jobs
      .filter((j) => !isAway(j))
      .map((j) => ({
        of: j.itemId ?? j.requestId,
        row: { key: j.id, href: `/communications/requests/${j.requestId}`, title: j.what, what: j.step?.facts === "wrong" ? "Something is wrong on the draft" : TO_DO[j.kind], ownerId: j.ownerId, owner: j.owner, day: j.step ? j.step.day : j.dueOn, more: 0, place: null } as NextRow,
      })),
    ...places.map((p) => ({
      of: p.itemId,
      row: {
        key: p.itemPlaceId,
        href: `/communications/${p.itemId}`,
        title: p.title,
        what: [p.placeName, p.detail, p.design && p.design.state !== "done" ? "waits for the design" : ""].filter(Boolean).join(" · "),
        ownerId: p.ownerId,
        owner: p.owner,
        day: p.day,
        more: 0,
        place: { id: p.itemPlaceId, version: p.version },
      } as NextRow,
    })),
  ];
  const soon = addDays(today, 7);
  return [...new Set(all.map((x) => x.of))]
    .flatMap((of) => {
      const rows = all.filter((x) => x.of === of).map((x) => x.row).sort(byDay);
      const shown = rows.filter((r) => r.day !== null && r.day <= soon);
      if (shown.length === 0) shown.push(rows[0]!);
      return shown.map((r, i) => (i === shown.length - 1 ? { ...r, more: rows.length - shown.length } : r));
    })
    .sort(byDay);
}

/** A day beside something to do: late in days, then the weekday, then the date. */
export function dayWords(day: string | null, today: string): { words: string; tone: "danger" | "warning" | "neutral" } {
  if (day === null) return { words: "No day set", tone: "neutral" };
  const left = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (left < 0) return { words: left === -1 ? "1 day late" : `${-left} days late`, tone: "danger" };
  return { words: left === 0 ? "Today" : left < 7 ? WEEKDAY_NAMES[weekdayOf(day)]! : monthDay(day), tone: left <= 2 ? "warning" : "neutral" };
}
