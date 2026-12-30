// Story 26.5: the rows under Leaving: the name, the last day, how much is done, what is late and what is next.

import Link from "@/components/controls/link";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import type { FinishedRun } from "@/data/access/offboarding";
import { lateTasks, type RunView } from "@/data/access/offboarding-view";
import { dayWords, longDayWords } from "@/data/hiring/onboarding-model";

function nextOf(view: RunView, today: string) {
  const open = view.tasks.filter((t) => t.state === "open" && t.due >= today);
  return open.sort((a, b) => a.due.localeCompare(b.due))[0];
}

export function LeavingRows({ rows, today, testId }: { rows: RunView[]; today: string; testId: string }) {
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card" data-testid={testId}>
      {rows.map((view) => {
        const late = lateTasks(view, today);
        const next = nextOf(view, today);
        return (
          <li
            key={view.run.id}
            className="relative grid items-center gap-x-4 gap-y-1.5 px-5 py-3.5 hover:bg-surface-subtle max-[759px]:px-4 min-[900px]:grid-cols-[minmax(0,1.5fr)_minmax(0,0.6fr)_minmax(0,1.5fr)]"
            data-testid="leaving-row"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={view.person.name} id={view.person.id} size={40} />
              <div className="min-w-0">
                <Link href={`/onboarding/leaving/${view.run.id}`} prefetch={false} className="break-words font-semibold text-text no-underline after:absolute after:inset-0 after:content-[''] hover:underline">
                  {view.person.name}
                </Link>
                <p className="m-0 break-words text-sm text-text-muted">
                  Last day {longDayWords(view.run.lastDay, today)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm max-[899px]:pl-[52px]">
              <span className="text-text-muted">
                {view.done} of {view.total} done
              </span>
              {late.length ? <span className={chipClass("danger")}>{late.length} late</span> : null}
            </div>
            <div className="min-w-0 text-sm max-[899px]:pl-[52px] min-[900px]:justify-self-end min-[900px]:text-right">
              {late.length ? (
                <p className="m-0 break-words text-danger-text">
                  Late: {late[0]!.title}
                  {late.length > 1 ? ` and ${late.length - 1} more` : ""}
                </p>
              ) : null}
              {next ? (
                <p className="m-0 break-words text-text-muted">
                  Next: {next.title}, due {dayWords(next.due, today)}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Those finished, under Finished: the name, the last day and whether they stayed. The rest is read when one is opened. */
export function LeftRows({ rows, today, testId }: { rows: FinishedRun[]; today: string; testId: string }) {
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card" data-testid={testId}>
      {rows.map((run) => (
        <li key={run.id} className="relative flex items-center gap-3 px-5 py-3.5 hover:bg-surface-subtle max-[759px]:px-4" data-testid="leaving-row">
          <Avatar name={run.name} id={run.personId} size={40} />
          <div className="min-w-0">
            <Link href={`/onboarding/leaving/${run.id}`} prefetch={false} className="break-words font-semibold text-text no-underline after:absolute after:inset-0 after:content-[''] hover:underline">
              {run.name}
            </Link>
            <p className="m-0 break-words text-sm text-text-muted">
              Last day {longDayWords(run.lastDay, today)}
              {run.stayed ? " · stayed" : ""}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
