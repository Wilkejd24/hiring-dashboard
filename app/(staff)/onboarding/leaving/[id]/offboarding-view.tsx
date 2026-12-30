"use client";

// Story 26.4: one person's offboarding, part by part.

import { useState } from "react";
import Link from "@/components/controls/link";
import type { MoreItem } from "@/components/controls/more-menu";
import { textButton } from "@/components/controls/styles";
import { SavedMessage } from "@/components/display/saved-message";
import { StepDialog } from "@/components/onboarding/step-dialog";
import type { OffboardingPage, TaskView } from "@/data/access/offboarding";
import { firstNameOf } from "@/data/core/first-name";
import { longDayWords, monthDayWords } from "@/data/hiring/onboarding-model";
import { groupsOf, type GroupKey } from "@/data/offboarding/days";
import { stepParts, type StepPart } from "@/data/offboarding/step-kinds";
import { countWords } from "@/data/receipts/hand-in-model";
import { addTaskAction, editTaskAction } from "./actions";
import { RunHead } from "./head";
import { Leftovers } from "./leftovers";
import { RightNow } from "./right-now";
import { RunDialogs, type RunDialog } from "./run-dialogs";
import { StepRow } from "./step-row";
import { WhoCanSee } from "./who-can-see";

/** Under the receipts step: how many are still out, and the panel that hands them in once it can. */
function ReceiptsLeft({ view, panel }: { view: OffboardingPage; panel: React.ReactNode }) {
  if (view.receipts.receipts + view.receipts.trips === 0) return null;
  return panel ? <div className="mt-2">{panel}</div> : <p className="m-0 text-sm">{countWords(view.receipts)} not handed in yet</p>;
}

/** The day, or "Through" the last of them, beside a part's heading. */
function aside(tasks: TaskView[], today: string): string | null {
  const days = [...new Set(tasks.map((t) => t.due))].sort();
  if (!days.length) return null;
  return days.length === 1 ? longDayWords(days[0]!, today) : `Through ${monthDayWords(days.at(-1)!, today)}`;
}

/** `receiptsPanel`: handing their receipts in for them, once that can be done. */
export function OffboardingView({ view, viewerId, receiptsPanel }: { view: OffboardingPage; viewerId: string; receiptsPanel: React.ReactNode }) {
  const groups = groupsOf(view.run);
  const inGroup = (key: GroupKey) => view.tasks.filter((t) => t.group === key);
  const [chosen, setChosen] = useState<GroupKey>(() => (groups.find((g) => inGroup(g.key).some((t) => t.state === "open")) ?? groups[0]!).key);
  const [dialog, setDialog] = useState<RunDialog | null>(null);
  const [editing, setEditing] = useState<TaskView | null>(null);
  const [adding, setAdding] = useState<StepPart | null>(null);
  const open = view.run.endedAt === null;
  const first = firstNameOf(view.person.name);
  const item = (id: RunDialog, label: string): MoreItem => ({ kind: "action", id, label, onSelect: () => setDialog(id) });
  const menu = open ? [item("lastDay", "Change the last day"), item("runner", "Change who runs it"), item("staying", `${first} is staying`)] : [];

  return (
    <section className="flex flex-col gap-6" data-testid="offboarding">
      <p className="m-0 text-sm text-text-muted">
        <Link href="/onboarding" className="inline-flex min-h-8 items-center font-semibold text-accent max-[759px]:min-h-11">
          Starting and leaving
        </Link>{" "}
        › {view.person.name}
      </p>
      <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
        <RunHead view={view} menu={menu} />
        <nav aria-label="Parts" className="grid grid-cols-2 gap-px overflow-hidden rounded-b-(--radius-lg) border-t border-divider bg-divider min-[760px]:flex">
          {groups.map((g) => {
            const counted = inGroup(g.key).filter((t) => t.state !== "skipped");
            const on = chosen === g.key;
            return (
              <a
                key={g.key}
                href={`#part-${g.key}`}
                aria-current={on ? "step" : undefined}
                onClick={() => setChosen(g.key)}
                className={`flex min-h-14 flex-1 flex-col justify-center px-4 py-3 no-underline hover:no-underline ${on ? "bg-accent-soft text-accent-soft-text" : "bg-surface text-text hover:bg-surface-subtle"}`}
              >
                <span className="font-semibold">{g.tab}</span>
                <span className={`text-sm ${on ? "" : "text-text-muted"}`}>{counted.length ? `${counted.filter((t) => t.state === "done").length} of ${counted.length} done` : "No steps"}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="grid items-start gap-6 min-[1000px]:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-6">
          {groups.map((g) => {
            const tasks = inGroup(g.key);
            // A step is added to one of the list's five parts; "Right now" takes none.
            const part = (stepParts as readonly string[]).includes(g.key) ? (g.key as StepPart) : g.key === "this_week" ? "week_after" : g.key === "then_today" ? "turn_off" : null;
            return (
              <section key={g.key} id={`part-${g.key}`} className="flex scroll-mt-20 flex-col gap-2.5" aria-labelledby={`part-${g.key}-title`} data-testid={`part-${g.key}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h2 id={`part-${g.key}-title`} className="m-0">
                    {g.title}
                  </h2>
                  <p className="m-0 text-sm text-text-muted">{aside(tasks, view.today)}</p>
                </div>
                {g.hint ? <p className="m-0 text-sm text-text-muted">{g.hint.replace("them", first)}</p> : null}
                {g.key === "right_now" ? (
                  <RightNow view={view} tasks={tasks} viewerId={viewerId} onEdit={setEditing} onEmailTo={() => setDialog("emailTo")} />
                ) : tasks.length ? (
                  <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
                    {tasks.map((t) => (
                      <StepRow key={t.id} task={t} view={view} viewerId={viewerId} onEdit={() => setEditing(t)} onEmailTo={() => setDialog("emailTo")}>
                        {t.mark === "receipts" ? <ReceiptsLeft view={view} panel={receiptsPanel} /> : null}
                        {t.mark === "leftovers" ? <Leftovers view={view} /> : null}
                      </StepRow>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-sm text-text-muted">Nothing in this part.</p>
                )}
                {open && part ? (
                  <button type="button" className={`${textButton} self-start`} aria-label={`Add a step to ${g.title}`} onClick={() => setAdding(part)}>
                    Add a step
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
        <aside className="flex flex-col gap-4">
          <WhoCanSee view={view} />
        </aside>
      </div>

      <RunDialogs open={dialog} view={view} onClose={() => setDialog(null)} />
      {adding ? <StepDialog staff={view.staff} onSave={(form) => addTaskAction(view.run.id, adding, form)} onClose={() => setAdding(null)} /> : null}
      {editing ? (
        <StepDialog
          staff={view.staff}
          values={{ title: editing.title, details: editing.details ?? "", who: editing.who, whoUserId: editing.whoUserId ?? "", takesBack: editing.takesBack ?? "" }}
          onSave={(form) => editTaskAction(view.run.id, editing.id, form)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <SavedMessage />
    </section>
  );
}
