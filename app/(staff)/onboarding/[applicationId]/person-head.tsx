"use client";

// The top of one new hire's onboarding: their name and start date, the main buttons, and the four phases.

import Link from "@/components/controls/link";
import { Avatar } from "@/components/display/avatar";
import type { NewHire } from "@/data/access/onboarding-staff";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { answersWords } from "@/data/hiring/onboarding-fits";
import { PHASES, longDayWords, type PhaseKey } from "@/data/hiring/onboarding-model";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { MoreMenu, type MoreItem } from "@/components/controls/more-menu";

export function PersonHead({
  hire,
  first,
  canManage,
  canSend,
  profileHref,
  menu,
  danger,
  chosen,
  onChoose,
  byPhase,
  onNote,
  onWelcome,
}: {
  hire: NewHire;
  first: string;
  canManage: boolean;
  canSend: boolean;
  profileHref: string | null;
  menu: MoreItem[];
  danger: MoreItem[];
  chosen: PhaseKey;
  onChoose: (key: PhaseKey) => void;
  byPhase: (key: PhaseKey) => TaskView[];
  onNote: () => void;
  onWelcome: () => void;
}) {
  const { view } = hire;
  const { today, startDate, status } = view;
  const sent = view.welcome.sentAt !== null;
  const counted = view.tasks.filter((t) => t.state !== "skipped");
  const done = counted.filter((t) => t.state === "done").length;
  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="new-hire-head">
      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 p-6 max-[759px]:p-4">
        <span className="self-start max-[759px]:hidden">
          <Avatar name={hire.name} id={hire.personId} size={56} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1 min-[760px]:min-w-72">
          <h1 className="m-0 break-words max-[759px]:pr-12">{hire.name}</h1>
          <p className="m-0 break-words text-sm text-text-muted max-[759px]:pr-12" data-testid="new-hire-line">
            {hire.roleTitle} · {startDate < today ? "started" : "starts"} {longDayWords(startDate, today)}
            {view.fits ? ` · ${answersWords(view.fits)}` : ""}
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
            <button type="button" className={`${sent || !canManage ? primaryButton : secondaryButton} min-h-11`} onClick={onNote} data-testid="new-hire-note">
              Send a note
            </button>
          ) : null}
          {canManage && !sent && status !== "cancelled" ? (
            <button type="button" className={`${primaryButton} min-h-11`} disabled={!view.hasEmail} onClick={onWelcome} data-testid="welcome-send">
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
                onClick={() => onChoose(phase.key)}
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
  );
}
