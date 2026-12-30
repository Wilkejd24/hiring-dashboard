"use client";

// Story 26.6: the two things that come first when the last day is already today: turning access off, then their email.

import { chipClass } from "@/components/display/chip";
import { Check } from "@/components/icons/icons";
import { formatDayTime, formatTime } from "@/components/formatting/format";
import type { OffboardingPage, TaskView } from "@/data/access/offboarding";
import { churchDate } from "@/data/core/church-date";
import { firstNameOf } from "@/data/core/first-name";
import { StepRow } from "./step-row";
import { TurnOff, TurnOn } from "./turn-off";

const circle = "flex size-6 items-center justify-center rounded-full border-2";

function Portal({ view, task }: { view: OffboardingPage; task: TaskView }) {
  const off = view.accessOff;
  const since = off ? (churchDate(off.at) === view.today ? formatTime(off.at) : formatDayTime(off.at)) : null;
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 max-[759px]:px-2.5" data-testid="right-now-portal" data-state={task.state}>
      <span className="flex size-11 shrink-0 items-center justify-center">
        <span className={`${circle} ${view.person.active ? "border-dashed border-border-strong" : "border-sage bg-sage text-white"}`}>{view.person.active ? null : <Check size={14} />}</span>
        <span className="sr-only">{view.person.active ? "Not done" : "Done"}</span>
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="m-0 font-semibold">Staff portal</p>
        <p className="m-0 text-sm text-text-muted">{view.person.active ? "Signs them out everywhere at once. Nothing is deleted." : since ? `Off since ${since}. Signed out everywhere.` : "Access is off. Signed out everywhere."}</p>
      </div>
      {view.run.endedAt ? null : !view.mayManageAccess ? (
        view.person.active ? <p className="m-0 text-sm text-text-muted">Ask a Portal admin to turn off portal access.</p> : null
      ) : view.person.active ? (
        <TurnOff personId={view.person.id} label="Turn off now" look="danger" />
      ) : (
        <TurnOn personId={view.person.id} />
      )}
      {view.person.active ? <span className={chipClass("warning")}>Today</span> : null}
    </li>
  );
}

export function RightNow({ view, tasks, viewerId, onEdit, onEmailTo }: { view: OffboardingPage; tasks: TaskView[]; viewerId: string; onEdit: (t: TaskView) => void; onEmailTo: () => void }) {
  // Access first, then email.
  const ordered = [...tasks].sort((a, b) => Number(b.mark === "portal_access") - Number(a.mark === "portal_access"));
  const seen = new Set(view.seers.map((s) => s.id));
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border-2 border-accent bg-surface p-0 shadow-card">
      {ordered.map((t) =>
        t.mark === "portal_access" ? (
          <Portal key={t.id} view={view} task={t} />
        ) : (
          <StepRow key={t.id} task={t} view={view} viewerId={viewerId} onEdit={() => onEdit(t)} onEmailTo={onEmailTo}>
            {t.state === "open" && !view.run.shownAt && !seen.has(t.assigneeId) ? <p className="m-0 text-sm font-semibold">{firstNameOf(t.assigneeName)} can’t see this yet, so call them.</p> : null}
          </StepRow>
        ),
      )}
    </ul>
  );
}
