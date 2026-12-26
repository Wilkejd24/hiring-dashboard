"use client";

import { useState, useTransition } from "react";
import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import type { TemplateOption } from "@/data/access/messages";
import type { NewHire } from "@/data/access/onboarding-staff";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { PHASES, phaseOf, type PhaseKey } from "@/data/hiring/onboarding-model";
import { formatDay } from "@/components/formatting/format";
import { completeOnboardingTaskAction } from "../../roles/onboarding-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { type MoreItem } from "../../roles/[roleId]/applications/[applicationId]/more-menu";
import { WelcomeEditor } from "../../roles/[roleId]/applications/[applicationId]/welcome-editor";
import { firstNameOf } from "./first-name";
import { PersonDialogs, type Open } from "./person-dialogs";
import { PersonHead } from "./person-head";
import { PhaseSection } from "./phase-section";
import { QuickWordAnswers } from "./quick-word-answers";
import { TaskRow } from "./task-row";
import { TheirSide } from "./their-side";

/** Open tasks first, then done, then skipped; within each, by due date. */
const RANK = { open: 0, done: 1, skipped: 2 } as const;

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
  const [dialog, setDialog] = useState<Open>(null);
  const [ticking, setTicking] = useState<string | null>(null);
  const [tickError, setTickError] = useState<string | null>(null);
  const [, startTick] = useTransition();
  const [chosen, setChosen] = useState<PhaseKey>(phaseOf(today, startDate));
  const close = () => setDialog(null);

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

      <PersonHead
        hire={hire}
        first={first}
        canManage={canManage}
        canSend={canSend}
        profileHref={profileHref}
        menu={menu}
        danger={danger}
        chosen={chosen}
        onChoose={setChosen}
        byPhase={byPhase}
        onNote={() => setDialog({ kind: "note" })}
        onWelcome={() => setDialog({ kind: "welcome" })}
      />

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
              <PhaseSection key={phase.key} phase={phase} tasks={byPhase(phase.key)} startDate={startDate} today={today}>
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
              </PhaseSection>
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
          <TheirSide hire={hire} first={first} />
          {hire.answers ? <QuickWordAnswers applicationId={hire.applicationId} firstName={first} answers={hire.answers} canMarkRead={canManage} /> : null}
          {canManage && status !== "cancelled" ? (
            <Card title="Welcome page" data-testid="new-hire-welcome">
              <WelcomeEditor view={view} applicationId={hire.applicationId} firstName={first} />
            </Card>
          ) : null}
          {children}
        </div>
      </div>

      <PersonDialogs dialog={dialog} close={close} hire={hire} first={first} templates={templates} />
    </section>
  );
}
