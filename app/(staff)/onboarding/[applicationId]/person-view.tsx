"use client";

import { useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { Avatar } from "@/app/ui/avatar";
import { Card } from "@/app/ui/card";
import { chipClass } from "@/app/ui/chip";
import { Check } from "@/app/ui/icons";
import type { TemplateOption } from "@/src/access/messages";
import type { NewHire } from "@/src/access/onboarding-staff";
import type { TaskView } from "@/src/hiring/onboarding-view";
import { HIRE_TASK_KIND_LABELS } from "@/src/hiring/onboarding-labels";
import { PHASES, dayWords, dueChip, longDayWords, monthDayWords, phaseOf, type PhaseKey } from "@/src/hiring/onboarding-model";
import { addDays } from "@/src/hiring/start-date";
import { churchDate } from "@/src/core/church-date";
import { formatDay, formatDayTime, formatTime } from "../../format";
import { cancelOnboardingAction, completeOnboardingTaskAction, skipOnboardingTaskAction } from "../../roles/actions";
import { announceSaved, ErrorBox, primaryButton, secondaryButton, textButton } from "../../roles/ui";
import { ChangeStartDateDialog } from "../../roles/[roleId]/applications/[applicationId]/change-start-date-dialog";
import { SendMessageDialog } from "../../roles/[roleId]/applications/[applicationId]/messages-card";
import { MoreMenu, type MoreItem } from "../../roles/[roleId]/applications/[applicationId]/more-menu";
import { hasNothingToRead, pageWarning, SendDialog, WelcomeEditor } from "../../roles/[roleId]/applications/[applicationId]/welcome-editor";
import { ReasonDialog, StartDialog, TaskDialog } from "../dialogs";
import { QuickWordAnswers } from "./quick-word-answers";

type Open =
  | { kind: "start" | "add" | "cancel" | "welcome" | "note" | "date" }
  | { kind: "edit" | "skip" | "paper"; task: TaskView }
  | null;

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function PersonView({
  hire,
  userId,
  canManage,
  canTickOwn,
  canSend,
  templates,
  profileHref,
  children,
}: {
  hire: NewHire;
  userId: string;
  /** `onboarding.manage`, on a hire that may be changed. */
  canManage: boolean;
  /** Ticking a task assigned to them (not on an archived hire, or by invitation only). */
  canTickOwn: boolean;
  /** May send this person a message (`message.send` and an email address). */
  canSend: boolean;
  templates: TemplateOption[];
  /** Null for someone without Hiring. */
  profileHref: string | null;
  /** What the new hire has sent in, for those who may see it. */
  children?: React.ReactNode;
}) {
  const { view } = hire;
  const { today, startDate, status } = view;
  const first = firstNameOf(hire.name);
  const active = status === "active";
  const sent = view.welcome.sentAt !== null;
  const [dialog, setDialog] = useState<Open>(null);
  const [ticking, setTicking] = useState<string | null>(null);
  const [tickError, setTickError] = useState<string | null>(null);
  const [, startTick] = useTransition();
  const [chosen, setChosen] = useState<PhaseKey>(phaseOf(today, startDate));
  const close = () => setDialog(null);

  const counted = view.tasks.filter((t) => t.state !== "skipped");
  const done = counted.filter((t) => t.state === "done").length;
  const byPhase = (key: PhaseKey) => view.tasks.filter((t) => phaseOf(t.dueDate, startDate) === key).sort((a, b) => RANK[a.state] - RANK[b.state]);
  const canTick = (t: TaskView) => active && canTickOwn && t.state === "open" && (canManage || (t.assigneeKind === "user" && t.assigneeUserId === userId));

  function tick(task: TaskView) {
    setTickError(null);
    setTicking(task.id);
    startTick(async () => {
      try {
        const result = await completeOnboardingTaskAction(task.id, {});
        if (result?.ok) announceSaved("Task done");
        else if (result) setTickError(result.error.message);
      } catch {
        setTickError("Couldn't save. Check your connection and try again.");
      } finally {
        setTicking(null);
      }
    });
  }

  const menu: MoreItem[] = [];
  if (canManage) menu.push({ kind: "action", id: "date", label: "Change start date…", onSelect: () => setDialog({ kind: "date" }), testId: "more-start-date" });
  if (profileHref) menu.push({ kind: "link", id: "profile", label: "Open candidate profile", href: profileHref, testId: "more-profile" });
  const danger: MoreItem[] = canManage && active ? [{ kind: "action", id: "cancel", label: "Cancel onboarding…", onSelect: () => setDialog({ kind: "cancel" }), testId: "onboarding-cancel" }] : [];

  const opened = hire.openedPageAt;
  const theirs = view.tasks.filter((t) => t.assigneeKind === "new_hire" && t.state !== "skipped");
  const theirsLeft = theirs.filter((t) => t.state === "open");

  return (
    <section className="flex flex-col gap-6" data-testid="new-hire">
      <p className="m-0 -my-2 text-sm text-text-muted">
        <Link href="/onboarding" className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
          New hires
        </Link>{" "}
        › {hire.name}
      </p>

      {hire.archived ? (
        <div role="status" className="rounded-md border border-l-4 border-charcoal bg-alabaster px-3 py-2.5 text-sm" data-testid="archived-banner">
          <b>Archived.</b> Read-only until you unarchive {hire.name} on their profile.
        </div>
      ) : null}
      {status === "cancelled" && view.cancel ? (
        <p className="m-0 rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,var(--tint))] px-3 py-2.5 text-sm" data-testid="onboarding-cancelled">
          <b>Cancelled</b> {formatDay(view.cancel.at)}
          {view.cancel.byName ? ` by ${view.cancel.byName}` : ""}. Reason: {view.cancel.reason}
        </p>
      ) : null}

      <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="new-hire-head">
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 p-6 max-[759px]:p-4">
          <span className="self-start max-[759px]:hidden">
            <Avatar name={hire.name} id={hire.personId} size={56} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 min-[760px]:min-w-72">
            <h1 className="m-0 break-words max-[759px]:pr-12">{hire.name}</h1>
            <p className="m-0 break-words text-sm text-text-muted max-[759px]:pr-12" data-testid="new-hire-line">
              {hire.roleTitle} · {startDate < today ? "started" : "starts"} {longDayWords(startDate, today)}
              {view.welcome.buddyName ? ` · buddy: ${view.welcome.buddyName}` : ""}
            </p>
            {counted.length > 0 ? (
              <div className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-surface-sunken" role="img" aria-label={`${done} of ${counted.length} tasks done`} data-testid="new-hire-bar">
                <div className="h-full bg-sage" style={{ width: `${Math.round((done / counted.length) * 100)}%` }} />
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 max-[759px]:w-full">
            {canManage && status !== "cancelled" ? (
              <Link href={`/applications/${hire.applicationId}/their-page`} className={`${secondaryButton} min-h-11`} data-testid="welcome-preview">
                See {first}&apos;s page
              </Link>
            ) : null}
            {canSend ? (
              <button type="button" className={`${sent || !canManage ? primaryButton : secondaryButton} min-h-11`} onClick={() => setDialog({ kind: "note" })} data-testid="new-hire-note">
                Send a note
              </button>
            ) : null}
            {canManage && !sent && status !== "cancelled" ? (
              <button type="button" className={`${primaryButton} min-h-11`} disabled={!view.hasEmail} onClick={() => setDialog({ kind: "welcome" })} data-testid="welcome-send">
                Send welcome
              </button>
            ) : null}
            <div className="max-[759px]:absolute max-[759px]:top-4 max-[759px]:right-4">
              <MoreMenu items={menu} danger={danger} />
            </div>
          </div>
          {canManage && !view.hasEmail && status !== "cancelled" ? (
            <p className="m-0 w-full text-sm text-text-muted">
              No email address, so the welcome can&apos;t be sent.{" "}
              {profileHref ? (
                <>
                  <Link href={`${profileHref}?open=edit`} className="underline underline-offset-4">
                    Add one on their profile
                  </Link>
                  .
                </>
              ) : (
                "Ask someone with Hiring to add one."
              )}
            </p>
          ) : null}
        </div>
        {status !== "not_started" ? (
          <nav aria-label="Phases" className="grid grid-cols-2 gap-px overflow-hidden rounded-b-(--radius-lg) border-t border-divider bg-divider min-[760px]:grid-cols-4">
            {PHASES.map((phase) => {
              const tasks = byPhase(phase.key).filter((t) => t.state !== "skipped");
              const on = chosen === phase.key;
              return (
                <a
                  key={phase.key}
                  href={`#phase-${phase.key}`}
                  aria-current={on ? "step" : undefined}
                  onClick={() => setChosen(phase.key)}
                  className={`flex min-h-14 flex-col justify-center px-5 py-3 no-underline hover:no-underline max-[759px]:px-4 ${on ? "bg-accent-soft text-accent-soft-text" : "bg-surface text-text hover:bg-surface-subtle"}`}
                  data-testid="new-hire-phase"
                >
                  <span className="font-semibold">{phase.label}</span>
                  <span className={`text-sm ${on ? "" : "text-text-muted"}`}>
                    {tasks.length === 0 ? "No tasks" : `${tasks.filter((t) => t.state === "done").length} of ${tasks.length} done`}
                  </span>
                </a>
              );
            })}
          </nav>
        ) : null}
      </div>

      <div className="flex flex-col gap-6 min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)] min-[1100px]:items-start">
        <div className="flex min-w-0 flex-col gap-6" data-testid="onboarding-tasks">
          {status === "not_started" ? (
            <Card title="Onboarding hasn't been started" data-testid="new-hire-not-started">
              <p className="m-0 text-base">{first} has no checklist yet.</p>
              {canManage ? (
                <button type="button" className={`${primaryButton} mt-3 min-h-11`} onClick={() => setDialog({ kind: "start" })} data-testid="onboarding-start-button">
                  Start onboarding…
                </button>
              ) : null}
            </Card>
          ) : (
            PHASES.map((phase) => (
              <Phase key={phase.key} phase={phase} tasks={byPhase(phase.key)} startDate={startDate} today={today}>
                {(t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    today={today}
                    hire={hire}
                    canTick={canTick(t)}
                    canManage={canManage && active}
                    busy={ticking === t.id}
                    onTick={() => (t.assigneeKind === "new_hire" ? setDialog({ kind: "paper", task: t }) : tick(t))}
                    onEdit={() => setDialog({ kind: "edit", task: t })}
                    onSkip={() => setDialog({ kind: "skip", task: t })}
                  />
                )}
              </Phase>
            ))
          )}
          {tickError ? <ErrorBox>{tickError}</ErrorBox> : null}
          {canManage && active ? (
            <div>
              <button type="button" className={`${secondaryButton} min-h-11`} onClick={() => setDialog({ kind: "add" })} data-testid="onboarding-add">
                Add task
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section className="flex flex-col gap-2.5" aria-labelledby="their-side" data-testid="new-hire-side">
            <h2 id="their-side" className="m-0">
              {first}&apos;s side
            </h2>
            <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
              <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="new-hire-opened">
                <p className="m-0 font-semibold">{opened ? "Opened their page" : "Hasn't opened their page"}</p>
                <p className="m-0 text-sm text-text-muted">
                  {opened ? whenOpened(opened, today) : view.welcome.sentAt ? `Welcome sent ${formatDay(view.welcome.sentAt)}` : "The welcome hasn't been sent."}
                </p>
              </li>
              <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="new-hire-their-tasks">
                <p className="m-0 font-semibold">{theirs.length === 0 ? "No tasks of their own" : `${theirs.length - theirsLeft.length} of ${theirs.length} tasks done`}</p>
                {theirsLeft.length > 0 ? <p className="m-0 break-words text-sm text-text-muted">Left: {theirsLeft.map((t) => t.title).join(", ")}</p> : null}
              </li>
            </ul>
          </section>
          {hire.answers ? <QuickWordAnswers applicationId={hire.applicationId} firstName={first} answers={hire.answers} canMarkRead={canManage} /> : null}
          {canManage && status !== "cancelled" ? (
            <Card title="Welcome page" data-testid="new-hire-welcome">
              <WelcomeEditor view={view} applicationId={hire.applicationId} firstName={first} />
            </Card>
          ) : null}
          {children}
        </div>
      </div>

      {dialog?.kind === "start" ? <StartDialog open onClose={close} applicationId={hire.applicationId} templates={view.templates} firstName={first} hireName={hire.name} /> : null}
      {dialog?.kind === "add" ? <TaskDialog open onClose={close} applicationId={hire.applicationId} task={null} staff={view.staff} startDate={startDate} hireName={hire.name} /> : null}
      {dialog?.kind === "edit" ? <TaskDialog open onClose={close} applicationId={hire.applicationId} task={dialog.task} staff={view.staff} startDate={startDate} hireName={hire.name} /> : null}
      {dialog?.kind === "skip" ? (
        <ReasonDialog
          open
          onClose={close}
          title={`Skip “${dialog.task.title}”`}
          label="Reason"
          hint="Required. The task stays on the list as Skipped, with your reason."
          verb="Skip task"
          done="Task skipped"
          testId="onboarding-skip-dialog"
          field="reason"
          submit={(text) => skipOnboardingTaskAction(dialog.task.id, { reason: text })}
        />
      ) : null}
      {dialog?.kind === "paper" ? (
        <ReasonDialog
          open
          onClose={close}
          title={`Mark “${dialog.task.title}” done for ${first}`}
          label="Why are you marking it done for them?"
          hint="Required, for example: done on paper. Saved with the task."
          verb="Mark done"
          done="Task done"
          testId="onboarding-paper-dialog"
          field="note"
          submit={(text) => completeOnboardingTaskAction(dialog.task.id, { note: text })}
        />
      ) : null}
      {dialog?.kind === "cancel" ? (
        <ReasonDialog
          open
          onClose={close}
          title="Cancel onboarding"
          label="Reason"
          hint={`Required. This can't be undone. The tasks are kept. ${first}'s welcome link stops working and no more reminders go out.`}
          verb="Cancel onboarding"
          done="Onboarding cancelled"
          testId="onboarding-cancel-dialog"
          field="reason"
          submit={(text) => cancelOnboardingAction(hire.applicationId, { reason: text })}
        />
      ) : null}
      {dialog?.kind === "date" ? <ChangeStartDateDialog open onClose={close} applicationId={hire.applicationId} current={startDate} /> : null}
      {dialog?.kind === "welcome" ? <SendDialog open onClose={close} applicationId={hire.applicationId} firstName={first} again={false} warning={pageWarning(view, first)} /> : null}
      {dialog?.kind === "note" && hire.email ? <SendMessageDialog open onClose={close} applicationId={hire.applicationId} templates={templates} email={hire.email} /> : null}
    </section>
  );
}

/** Open tasks first, then done, then skipped; within each, by due date. */
const RANK = { open: 0, done: 1, skipped: 2 } as const;

function whenOpened(at: Date, today: string): string {
  const day = churchDate(at);
  if (day === today) return `Today, ${formatTime(at)}`;
  return day === addDays(today, -1) ? `Yesterday, ${formatTime(at)}` : formatDayTime(at);
}

function Phase({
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

const SIGNED: Record<NonNullable<TaskView["hireTaskKind"]>, string> = {
  tick: "ticked it",
  details: "filled it in",
  acknowledge: "signed off",
  upload: "uploaded it",
};

function doneLine(t: TaskView, first: string): string {
  const day = t.doneAt ? ` ${formatDay(t.doneAt)}` : "";
  if (!t.doneByName) return `${first} ${t.hireTaskKind ? SIGNED[t.hireTaskKind] : "did it"}${day}`;
  return `Marked done by ${t.doneByName}${day ? ` ·${day}` : ""}${t.doneNote ? ` · ${t.doneNote}` : ""}`;
}

const circle = "flex size-6 items-center justify-center rounded-full border-2";

function TaskRow({
  task: t,
  today,
  hire,
  canTick,
  canManage,
  busy,
  onTick,
  onEdit,
  onSkip,
}: {
  task: TaskView;
  today: string;
  hire: NewHire;
  canTick: boolean;
  canManage: boolean;
  busy: boolean;
  onTick: () => void;
  onEdit: () => void;
  onSkip: () => void;
}) {
  const first = firstNameOf(hire.name);
  const who = t.assigneeKind === "new_hire" ? first : t.assigneeKind === "user" ? firstNameOf(t.assigneeName) : t.assigneeName;
  const avatar =
    t.assigneeKind === "new_hire"
      ? { name: hire.name, id: hire.personId }
      : { name: t.assigneeName, id: t.assigneeUserId ?? "hiring-manager" };
  const chip = dueChip(t, today);
  const line =
    t.state === "done"
      ? doneLine(t, first)
      : t.state === "skipped"
        ? `Skipped${t.skippedByName ? ` by ${t.skippedByName}` : ""}: ${t.skipReason}`
        : `Due ${dayWords(t.dueDate, today)} · ${who}${t.hireTaskKind ? ` · ${HIRE_TASK_KIND_LABELS[t.hireTaskKind]}` : ""}`;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 max-[759px]:items-start max-[759px]:gap-2 max-[759px]:px-2.5" data-testid="onboarding-task" data-state={t.state}>
      {canTick ? (
        <button
          type="button"
          className="group flex size-11 shrink-0 items-center justify-center rounded-full"
          aria-label={t.assigneeKind === "new_hire" ? `Mark “${t.title}” done for ${first}` : `Mark “${t.title}” done`}
          disabled={busy}
          onClick={onTick}
          data-testid="onboarding-done"
        >
          <span className={`${circle} border-border-strong text-transparent group-hover:border-sage group-hover:text-sage group-disabled:animate-pulse`}>
            <Check size={14} />
          </span>
        </button>
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center">
          <span className={`${circle} ${t.state === "done" ? "border-sage bg-sage text-white" : t.state === "skipped" ? "border-dashed border-border-strong" : "border-border-strong"}`}>
            {t.state === "done" ? <Check size={14} /> : null}
          </span>
          <span className="sr-only">{t.state === "done" ? "Done" : t.state === "skipped" ? "Skipped" : "Not done"}</span>
        </span>
      )}
      <div className="min-w-0 flex-1 max-[759px]:pt-2">
        <p className={`m-0 break-words font-semibold ${t.state === "skipped" ? "text-text-muted line-through" : ""}`}>{t.title}</p>
        <p className="m-0 break-words text-sm text-text-muted">{line}</p>
        {hasNothingToRead(t) ? (
          <p className="m-0 mt-1">
            <span className={chipClass("warning")} data-testid="onboarding-needs-file">
              Needs a file
            </span>
          </p>
        ) : null}
        {t.details ? <p className="m-0 mt-1 break-words text-sm whitespace-pre-wrap">{t.details}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 max-[759px]:pt-1 max-[379px]:flex-col-reverse max-[379px]:items-end">
        {chip ? (
          <span className={chipClass(chip.late ? "danger" : "warning")} data-testid={chip.late ? "onboarding-overdue" : "onboarding-due"}>
            {chip.text}
          </span>
        ) : null}
        <span className="max-[759px]:hidden">
          <Avatar name={avatar.name} id={avatar.id} size={32} />
        </span>
        {canManage && t.state === "open" ? (
          <MoreMenu
            label={`More for “${t.title}”`}
            items={[
              { kind: "action", id: "edit", label: "Edit", onSelect: onEdit, testId: "onboarding-edit" },
              { kind: "action", id: "skip", label: "Skip…", onSelect: onSkip, testId: "onboarding-skip" },
            ]}
            danger={[]}
          />
        ) : (
          // Keeps the avatars in one column.
          canManage ? <span className="size-9 max-[759px]:hidden" /> : null
        )}
      </div>
    </li>
  );
}
