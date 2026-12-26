// One phase of the checklist (before day one, first day and so on): its heading, its dates and its tasks.

import type { TaskView } from "@/data/hiring/onboarding-view";
import { PHASES, dayWords, longDayWords, monthDayWords } from "@/data/hiring/onboarding-model";
import { addDays } from "@/data/hiring/start-date";

export function PhaseSection({
  phase,
  tasks,
  startDate,
  today,
  children,
}: {
  phase: (typeof PHASES)[number];
  tasks: TaskView[];
  startDate: string;
  today: string;
  children: (task: TaskView) => React.ReactNode;
}) {
  const open = tasks.filter((t) => t.state === "open");
  const lastDue = open.reduce((d, t) => (t.dueDate > d ? t.dueDate : d), "");
  const aside =
    phase.key === "before"
      ? lastDue
        ? lastDue < today
          ? `Was due by ${dayWords(lastDue, today)}`
          : `Everything here is due by ${dayWords(lastDue, today)}`
        : null
      : phase.key === "first_day"
        ? longDayWords(startDate, today)
        : `Through ${monthDayWords(addDays(startDate, phase.key === "first_week" ? 7 : 90), today)}`;
  const headingId = `phase-${phase.key}-title`;
  return (
    <section id={`phase-${phase.key}`} className="flex scroll-mt-20 flex-col gap-2.5" aria-labelledby={headingId} data-testid={`phase-${phase.key}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={headingId} className="m-0">
          {phase.label}
        </h2>
        {aside ? <p className="m-0 text-sm text-text-muted">{aside}</p> : null}
      </div>
      {tasks.length === 0 ? (
        <p className="m-0 text-sm text-text-muted">Nothing due in this part.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">{tasks.map(children)}</ul>
      )}
    </section>
  );
}
