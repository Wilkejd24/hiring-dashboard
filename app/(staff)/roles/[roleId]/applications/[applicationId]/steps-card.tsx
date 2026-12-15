"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { StepView } from "@/src/access/candidates";
import { assessmentSummary, assessmentTitle } from "@/src/hiring/assessments";
import { stepKindLabel } from "@/src/hiring/setup-definition";
import { formatDay } from "../../../../format";
import { stepAction } from "../../../step-actions";
import { announceSaved, ErrorBox, secondaryButton } from "../../../ui";

const STATE_LABELS = { not_sent: "Not sent", sent: "To do", completed: "Completed" } as const;
const STATE_STYLES = {
  not_sent: "border border-alabaster bg-white text-[#5e5b58]",
  sent: "bg-[color-mix(in_srgb,var(--ccc-wheat)_40%,white)] text-charcoal",
  completed: "bg-[color-mix(in_srgb,var(--ccc-sage)_25%,white)] text-charcoal",
} as const;

/** Answers as plain text, each under the question text copied at submission (E04-REQ-36). */
export function Answers({ answers, testId }: { answers: { questionId: string; label: string; answer: string }[]; testId: string }) {
  return (
    <dl className="mt-2 flex flex-col gap-2.5" data-testid={testId}>
      {answers.map((a) => (
        <div key={a.questionId}>
          <dt className="text-sm font-semibold text-espresso">{a.label}</dt>
          <dd className="whitespace-pre-wrap break-words text-[15px]">{a.answer || <span className="text-[#6d6a66]">No answer</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What a step submission holds, as plain text: answers, a video link (new tab, D10) or assessment results (E04-REQ-33, 34, 36). */
function Submission({ s, testId }: { s: StepView["submissions"][number]; testId: string }) {
  return (
    <>
      {s.answers.length > 0 ? <Answers answers={s.answers} testId={testId} /> : null}
      {s.video ? (
        <dl className="mt-2 flex flex-col gap-2.5" data-testid={`${testId}-video`}>
          <div>
            <dt className="text-sm font-semibold text-espresso">Video link</dt>
            <dd className="break-all text-[15px]">
              <a href={s.video.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-espresso underline underline-offset-4" data-testid="video-link">
                {s.video.url}
              </a>
            </dd>
          </div>
          {s.video.note ? (
            <div>
              <dt className="text-sm font-semibold text-espresso">Note</dt>
              <dd className="whitespace-pre-wrap break-words text-[15px]">{s.video.note}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {s.results.length > 0 ? (
        <dl className="mt-2 flex flex-col gap-2.5" data-testid={`${testId}-results`}>
          {s.results.map((r) => (
            <div key={r.id}>
              <dt className="text-sm font-semibold text-espresso">{assessmentTitle(r.assessment, r.otherName)}</dt>
              <dd className="whitespace-pre-wrap break-words text-[15px]">
                {assessmentSummary(r.assessment, r.fields) || <span className="text-[#6d6a66]">{r.document ? "File only" : r.notes ? "Notes only" : "Result recorded"}</span>}
              </dd>
            </div>
          ))}
          <p className="text-sm text-[#6d6a66]">Notes and files are under the assessments step.</p>
        </dl>
      ) : null}
    </>
  );
}

/** Send, Send again or Ask again for one step (E04-REQ-28, 32). */
function StepButton({ applicationId, view, firstName }: { applicationId: string; view: StepView; firstName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const kind = view.state === "completed" ? "ask_again" : "send";
  const label = view.state === "completed" ? "Ask again" : view.state === "sent" ? "Send again" : "Send";
  return (
    <div className="mt-2">
      <button
        type="button"
        className={secondaryButton}
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await stepAction(kind, applicationId, view.step.id);
              if (result.ok) announceSaved(kind === "ask_again" ? `Asked ${firstName} again.` : `Sent to ${firstName}.`);
              else setError(result.error.message);
            } catch {
              setError("Couldn't send. Check your connection and try again.");
            }
          });
        }}
      >
        {pending ? `${label}…` : label}
      </button>
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </div>
  );
}

/**
 * E04-REQ-24, 28, 32, 36 (OKR-3): the profile's Steps card. The answers the
 * application came with, then each step of the application's own setup
 * version with its state, dates and answers (earlier answers kept after
 * Ask again). `canManage` (`candidate_step.manage`) shows Send, Send again
 * and Ask again on every step; interviewers only read. A video link opens in
 * a new tab and is never embedded (D10).
 */
export function StepsCard({
  applicationId,
  steps,
  assessmentsPanel,
  canManage,
  hasEmail,
  closed,
  firstName,
}: {
  applicationId: string;
  steps: StepView[];
  /** E07-REQ-24: the recorded results and Record result, shown under the assessments step. */
  assessmentsPanel: ReactNode;
  canManage: boolean;
  hasEmail: boolean;
  closed: boolean;
  firstName: string;
}) {
  const assessmentsAt = steps.findIndex((v) => v.step.kind === "assessments");
  return (
    <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="steps-card">
      <h4>Steps and assessments</h4>
      {canManage && !hasEmail && steps.length > 0 ? (
        <p className="mt-2 text-sm text-[#6d6a66]">Add an email address to send steps.</p>
      ) : null}
      <ol className="m-0 list-none p-0">
        {steps.map((v, index) => {
          const live = v.submissions.find((s) => s.supersededAt === null) ?? null;
          const earlier = v.submissions.filter((s) => s.supersededAt !== null);
          return (
            <li key={v.step.id} className="border-b border-alabaster py-3 last:border-b-0" data-testid="step-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <b>{v.step.title}</b> <span className="text-sm text-[#6d6a66]">· {stepKindLabel(v.step.kind)}</span>
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_STYLES[v.state]}`} data-testid="step-state">
                  {STATE_LABELS[v.state]}
                </span>
              </div>
              <p className="mt-0.5 text-sm tabular-nums text-[#6d6a66]" data-testid="step-dates">
                {v.sentAt ? (v.sentByName ? `Sent ${formatDay(v.sentAt)} by ${v.sentByName}` : `Opened on apply ${formatDay(v.sentAt)}`) : "Not sent yet"}
                {v.completedAt ? ` · completed ${formatDay(v.completedAt)}` : ""}
              </p>
              {live ? <Submission s={live} testId="step-answers" /> : null}
              {earlier.length > 0 ? (
                <details className="mt-2" data-testid="earlier-answers">
                  <summary className="text-sm font-semibold">Earlier answers ({earlier.length})</summary>
                  {earlier.map((s) => (
                    <div key={s.id} className="mt-2 border-l-2 border-alabaster pl-2">
                      <p className="text-sm tabular-nums text-[#6d6a66]">
                        Sent {formatDay(s.submittedAt)} · asked again {formatDay(s.supersededAt!)}
                      </p>
                      <Submission s={s} testId="earlier-answer-list" />
                    </div>
                  ))}
                </details>
              ) : null}
              {canManage && hasEmail && !closed ? <StepButton applicationId={applicationId} view={v} firstName={firstName} /> : null}
              {index === assessmentsAt ? <div className="mt-3 border-t border-alabaster pt-3 empty:hidden">{assessmentsPanel}</div> : null}
            </li>
          );
        })}
      </ol>
      {assessmentsAt === -1 ? <div className="mt-3 border-t border-alabaster pt-3 empty:hidden">{assessmentsPanel}</div> : null}
    </div>
  );
}
