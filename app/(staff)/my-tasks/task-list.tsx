"use client";

import { useState, useTransition } from "react";
import Link from "@/components/controls/link";
import { chipClass } from "@/components/display/chip";
import { Check, ClipboardCheck } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { dayWords, dueChip, longDayWords } from "@/data/hiring/onboarding-model";
import { churchDate } from "@/data/core/church-date";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { completeMyTaskAction } from "./actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** One row as the browser gets it: only what is drawn (story 20.3). */
export type TaskRowData = {
  id: string;
  title: string;
  hireName: string;
  startDate: string;
  dueDate: string;
  doneAt: Date | null;
  /** On My tasks only; Home leaves them out. */
  roleTitle?: string;
  details?: string | null;
  /** An offboarding step: `startDate` is the last day. */
  leaving?: true;
  href?: string | null;
};

/** The reader's own tasks, on Home and on My tasks, each with "Mark done" while it is open. */
export function TaskList({ tasks, today }: { tasks: TaskRowData[]; today: string }) {
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
      {tasks.map((t) => (
        <Row key={t.id} task={t} today={today} />
      ))}
    </ul>
  );
}

function Row({ task: t, today }: { task: TaskRowData; today: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const done = t.doneAt !== null;
  const chip = done ? null : dueChip({ state: "open", dueDate: t.dueDate }, today);

  function markDone() {
    setError(null);
    start(async () => {
      try {
        const result = await completeMyTaskAction(t.id, t.leaving);
        if (result.ok) announceSaved("Task done");
        else setError(result.message);
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="my-task">
      <div className="flex gap-3 min-[760px]:items-center">
        {done ? <Check size={20} className="mt-0.5 shrink-0 text-sage min-[760px]:mt-0" /> : <ClipboardCheck size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />}
        <div className="flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words font-semibold">
              {t.href ? (
                <Link href={t.href} prefetch={false} className="text-text">
                  {t.title}
                </Link>
              ) : (
                t.title
              )}
            </p>
            <p className="m-0 break-words text-sm text-text-muted">
              for {t.hireName}
              {t.roleTitle ? `, ${t.roleTitle}` : ""}, {t.leaving ? "last day" : t.startDate < today ? "started" : "starts"} {longDayWords(t.startDate, today)}
            </p>
            {t.details ? <p className="m-0 mt-1 break-words text-sm whitespace-pre-wrap">{t.details}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {done ? (
              <span className="text-sm text-text-muted">Done {dayWords(churchDate(t.doneAt!), today)}</span>
            ) : (
              <>
                {chip?.late ? <span className={chipClass("danger")}>Late</span> : <span className={chip ? chipClass("warning") : "text-sm text-text-muted"}>Due {dayWords(t.dueDate, today)}</span>}
                <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} onClick={markDone} data-testid="my-task-done">
                  {pending ? "Saving…" : "Mark done"}
                  <span className="sr-only">: {t.title}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </li>
  );
}
