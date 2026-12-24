"use client";

import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import type { ToDo } from "@/src/access/communications";
import { longDay, monthDay } from "@/src/communications/days";
import { placeChip } from "@/src/communications/due";
import { ErrorBox } from "../../roles/ui";
import { markReadyAction } from "../actions";
import { PlaceGlyph } from "../place-icon";
import { StateChip } from "../state-chip";
import { useSave } from "../use-save";

export type Job = ToDo["places"][number];

export function JobList({ title, jobs, today, showOwner = false, empty }: { title: string; jobs: Job[]; today: string; showOwner?: boolean; empty?: string }) {
  const { save, pending, error } = useSave();
  const days = [...new Set(jobs.map((j) => (j.due.kind === "late" ? "late" : j.day)))];
  return (
    <section aria-label={title} className="flex flex-col gap-2" data-testid="to-do-list">
      <h2 className="m-0">{title}</h2>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      {jobs.length === 0 ? <p className="m-0 text-sm text-text-muted">{empty}</p> : null}
      {days.map((day) => (
        <div key={day} className="flex flex-col gap-1.5">
          <h3 className="m-0 text-sm font-semibold text-text-muted">{day === "late" ? "Late" : day === today ? "Today" : longDay(day)}</h3>
          <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
            {jobs
              .filter((j) => (j.due.kind === "late" ? "late" : j.day) === day)
              .map((j) => (
                <li key={j.itemPlaceId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-testid="to-do-row">
                  <PlaceGlyph icon={j.icon} className="shrink-0 text-text-muted" />
                  <div className="min-w-0 flex-1 basis-40">
                    <Link href={`/communications/${j.itemId}`} className="block font-semibold text-text no-underline hover:underline">
                      {j.title}
                    </Link>
                    <span className="block text-sm text-text-muted">
                      {[j.placeName, j.detail, day === "late" ? monthDay(j.day) : null].filter(Boolean).join(" · ")}
                      {showOwner ? ` · ${j.owner}` : ""}
                    </span>
                  </div>
                  <StateChip chip={placeChip("to_do", j.due, today, j.design)} />
                    <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => save(() => markReadyAction(j.itemPlaceId, j.version), "Marked ready")}>
                      Mark ready
                      <span className="sr-only">
                        : {j.title}, {j.placeName}
                      </span>
                    </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
