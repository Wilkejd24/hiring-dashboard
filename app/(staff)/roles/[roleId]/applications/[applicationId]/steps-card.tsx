"use client";

import { useState, useTransition } from "react";
import type { FormAnswer, StepView } from "@/src/access/candidates";
import { isAnswerable, stepKindLabel } from "@/src/hiring/setup-definition";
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
function Answers({ answers, testId }: { answers: { questionId: string; label: string; answer: string }[]; testId: string }) {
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
 * and Ask again on questionnaire steps; interviewers only read.
 */
export function StepsCard({
  applicationId,
  steps,
  formAnswers,
  canManage,
  hasEmail,
  closed,
  firstName,
}: {
  applicationId: string;
  steps: StepView[];
  formAnswers: FormAnswer[] | null;
  canManage: boolean;
  hasEmail: boolean;
  closed: boolean;
  firstName: string;
}) {
  if (steps.length === 0 && !formAnswers) return null;
  return (
    <div className="order-1 rounded-lg border border-alabaster bg-white p-5" data-testid="steps-card">
      <h4>Steps</h4>
      {formAnswers && formAnswers.length > 0 ? (
        <div className="mt-2 border-b border-alabaster pb-3" data-testid="form-answers">
          <p className="text-sm font-semibold">On the application form</p>
          <Answers answers={formAnswers} testId="form-answer-list" />
        </div>
      ) : null}
      {canManage && !hasEmail && steps.length > 0 ? (
        <p className="mt-2 text-sm text-[#6d6a66]">Add an email address to send steps.</p>
      ) : null}
      <ol className="m-0 list-none p-0">
        {steps.map((v) => {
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
              {live ? <Answers answers={live.answers} testId="step-answers" /> : null}
              {earlier.length > 0 ? (
                <details className="mt-2" data-testid="earlier-answers">
                  <summary className="text-sm font-semibold">Earlier answers ({earlier.length})</summary>
                  {earlier.map((s) => (
                    <div key={s.id} className="mt-2 border-l-2 border-alabaster pl-2">
                      <p className="text-sm tabular-nums text-[#6d6a66]">
                        Sent {formatDay(s.submittedAt)} · asked again {formatDay(s.supersededAt!)}
                      </p>
                      <Answers answers={s.answers} testId="earlier-answer-list" />
                    </div>
                  ))}
                </details>
              ) : null}
              {canManage && hasEmail && !closed && isAnswerable(v.step.kind) ? (
                <StepButton applicationId={applicationId} view={v} firstName={firstName} />
              ) : null}
              {!isAnswerable(v.step.kind) ? <p className="mt-1 text-sm text-[#6d6a66]">This kind of step can&apos;t be sent yet.</p> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
