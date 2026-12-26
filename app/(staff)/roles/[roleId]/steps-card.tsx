"use client";

import { Card } from "@/components/display/card";
import { useState, useTransition, type ReactNode } from "react";
import type { StepView } from "@/data/access/candidates";
import { assessmentSummary, assessmentTitle } from "@/data/hiring/assessments";
import { stepKindLabel } from "@/data/hiring/setup-text";
import { formatDay } from "@/components/formatting/format";
import { stepAction } from "../step-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { documentLinkAction } from "./applications/[applicationId]/document-actions";
import { StaffStepButton } from "./staff-step-dialog";
import Link from "@/components/controls/link";

const STATE_LABELS = { not_sent: "Not sent", sent: "To do", completed: "Completed" } as const;
const STATE_STYLES = {
  not_sent: "border border-divider bg-surface text-text-muted",
  sent: "bg-[color-mix(in_srgb,var(--ccc-wheat)_40%,var(--tint))] text-charcoal",
  completed: "bg-[color-mix(in_srgb,var(--ccc-sage)_25%,var(--tint))] text-charcoal",
} as const;

/** Answers as plain text, each under the question text copied at submission (E04-REQ-36). */
export function Answers({ answers, testId }: { answers: { questionId: string; label: string; answer: string; requiredBlank?: boolean }[]; testId: string }) {
  return (
    <dl className="mt-2 flex flex-col gap-2.5" data-testid={testId}>
      {answers.map((a) => (
        <div key={a.questionId}>
          <dt className="text-sm font-semibold text-espresso">{a.label}</dt>
          <dd className="whitespace-pre-wrap break-words text-[15px]">{a.answer || <span className="text-text-muted">{a.requiredBlank ? "Left blank (required)" : "No answer"}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Added by <name>" and the date, on what staff recorded for the candidate. */
export function AddedBy({ s }: { s: StepView["submissions"][number] }) {
  if (!s.addedByName) return null;
  return (
    <p className="mt-1 text-sm tabular-nums text-text-muted" data-testid="added-by">
      Added by {s.addedByName} · {formatDay(s.submittedAt)}
    </p>
  );
}

/** The completed questionnaire staff attached, downloaded by a 5-minute link. */
export function StepFile({ file }: { file: { id: string; fileName: string } | null }) {
  const [error, setError] = useState<string | null>(null);
  if (!file) return null;
  return (
    <div data-testid="step-file">
      <button
        type="button"
        className={`${textButton} -ml-3 min-h-11 break-all text-left`}
        onClick={async () => {
          setError(null);
          const result = await documentLinkAction(file.id, "attachment").catch(() => null);
          if (!result?.ok) {
            setError(result?.error.message ?? "Couldn't open this file. Try again.");
            return;
          }
          const a = document.createElement("a");
          a.href = result.data.url;
          a.download = file.fileName;
          a.rel = "noopener";
          document.body.appendChild(a);
          a.click();
          a.remove();
        }}
      >
        Download {file.fileName}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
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
                {assessmentSummary(r.assessment, r.fields) || <span className="text-text-muted">{r.document ? "File only" : r.notes ? "Notes only" : "Result recorded"}</span>}
              </dd>
            </div>
          ))}
          <p className="text-sm text-text-muted">Notes and files are under the assessments step.</p>
        </dl>
      ) : null}
      <StepFile file={s.file} />
      <AddedBy s={s} />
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
    <div>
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
  roleId,
}: {
  roleId: string;
  applicationId: string;
  steps: StepView[];
  /** E07-REQ-24: the recorded results and Record result, shown under the assessments step. */
  assessmentsPanel: ReactNode;
  canManage: boolean;
  hasEmail: boolean;
  closed: boolean;
  firstName: string;
}) {
  // A step added to the role later is offered to those who can record it; others see it once there is something in it.
  const shown = steps.filter((v) => !v.later || canManage || v.candidateStepId !== null);
  const assessmentsAt = shown.findIndex((v) => v.step.kind === "assessments");
  const missing = (["questionnaire", "intro_video"] as const).filter((kind) => !steps.some((v) => v.step.kind === kind));
  return (
    <Card title="Steps and assessments" data-testid="steps-card">
      {canManage && !hasEmail && shown.length > 0 ? (
        <p className="mt-2 text-sm text-text-muted">Add an email address to send steps.</p>
      ) : null}
      <ol className="m-0 list-none p-0">
        {shown.map((v, index) => {
          const live = v.submissions.find((s) => s.supersededAt === null) ?? null;
          const earlier = v.submissions.filter((s) => s.supersededAt !== null);
          return (
            <li key={v.step.id} className="border-b border-divider py-3 last:border-b-0" data-testid="step-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <b>{v.step.title}</b> <span className="text-sm text-text-muted">· {stepKindLabel(v.step.kind)}</span>
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_STYLES[v.state]}`} data-testid="step-state">
                  {v.later && v.state === "not_sent" ? "Not added" : STATE_LABELS[v.state]}
                </span>
              </div>
              <p className="mt-0.5 text-sm tabular-nums text-text-muted" data-testid="step-dates">
                {v.sentAt
                  ? v.sentByName
                    ? `Sent ${formatDay(v.sentAt)} by ${v.sentByName}`
                    : `Opened on apply ${formatDay(v.sentAt)}`
                  : v.later
                    ? `Added to the role after ${firstName} was entered`
                    : v.state === "completed"
                      ? "Never sent"
                      : "Not sent yet"}
                {v.completedAt ? ` · completed ${formatDay(v.completedAt)}` : ""}
              </p>
              {live ? <Submission s={live} testId="step-answers" /> : null}
              {earlier.length > 0 ? (
                <details className="mt-2" data-testid="earlier-answers">
                  <summary className="text-sm font-semibold">Earlier answers ({earlier.length})</summary>
                  {earlier.map((s) => (
                    <div key={s.id} className="mt-2 border-l-2 border-divider pl-2">
                      <p className="text-sm tabular-nums text-text-muted">
                        {s.addedByName ? "Added" : "Sent"} {formatDay(s.submittedAt)} · {s.corrected ? "corrected" : "asked again"} {formatDay(s.supersededAt!)}
                      </p>
                      <Submission s={s} testId="earlier-answer-list" />
                    </div>
                  ))}
                </details>
              ) : null}
              {canManage ? (
                <div className="mt-2 flex flex-wrap items-start gap-2 empty:hidden">
                  {v.step.kind !== "assessments" ? <StaffStepButton applicationId={applicationId} view={v} firstName={firstName} /> : null}
                  {hasEmail && !closed && !v.later ? <StepButton applicationId={applicationId} view={v} firstName={firstName} /> : null}
                </div>
              ) : null}
              {index === assessmentsAt ? <div className="mt-3 border-t border-divider pt-3 empty:hidden">{assessmentsPanel}</div> : null}
            </li>
          );
        })}
      </ol>
      {canManage && missing.length > 0 ? (
        <p className="mt-3 text-sm text-text-muted" data-testid="add-step-hint">
          To record {missing.map((k) => (k === "questionnaire" ? "questionnaire answers" : "an intro video")).join(" or ")},{" "}
          <Link href={`/roles/${roleId}/setup?step=4`} className="inline-block py-2 font-semibold text-espresso underline underline-offset-4">
            add the step in role setup
          </Link>
          .
        </p>
      ) : null}
      {assessmentsAt === -1 ? <div className="mt-3 border-t border-divider pt-3 empty:hidden">{assessmentsPanel}</div> : null}
    </Card>
  );
}
