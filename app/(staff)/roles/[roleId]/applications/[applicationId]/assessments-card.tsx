"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import type { ResultView } from "@/data/access/candidates";
import { assessmentFormValues } from "@/data/hiring/assessment-form";
import {
  assessmentKeys,
  assessmentLabel,
  assessmentSummary,
  assessmentTitle,
  isAssessmentKey,
  type AssessmentKey,
} from "@/data/hiring/assessments";
import { assessmentValues } from "@/components/assessments/assessment-fields";
import { OneAssessment } from "@/components/assessments/one-assessment";
import { formatDay } from "@/components/formatting/format";
import { recordAssessmentAction } from "../../../assessment-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useFormChanged } from "@/components/unsaved-work/leaving";
import { documentLinkAction } from "./document-actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const SOURCE_TEXT = { form: "From the application form", step: "From the assessments step", staff: "Recorded" } as const;

/** One result's source line: where it came from, who recorded it, when. */
function sourceLine(r: ResultView, firstName: string): string {
  const day = formatDay(r.recordedAt);
  if (r.source === "staff") return `Recorded by ${r.recordedByName ?? "staff"} · ${day}`;
  return `${SOURCE_TEXT[r.source]} (${firstName}) · ${day}`;
}

/** Groups results by assessment (and "Other" by its name), newest first in each. */
function groupsOf(results: ResultView[]): { key: string; assessment: AssessmentKey; current: ResultView | null; earlier: ResultView[] }[] {
  const map = new Map<string, ResultView[]>();
  for (const r of results) {
    const key = r.assessment === "other" ? `other:${(r.otherName ?? "").toLowerCase()}` : r.assessment;
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  const order = (k: string) => assessmentKeys.indexOf((k.startsWith("other:") ? "other" : k) as AssessmentKey);
  return [...map.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([key, list]) => {
      const current = list.find((r) => r.supersededAt === null) ?? null;
      return { key, assessment: list[0].assessment, current, earlier: list.filter((r) => r !== current) };
    });
}

/** E04-REQ-36: opens a result file by a 5-minute link (download), as the Documents card does. */
function FileButton({ document: doc, onError }: { document: { id: string; fileName: string }; onError: (message: string) => void }) {
  return (
    <button
      type="button"
      className={`${textButton} -ml-3 break-all text-left`}
      onClick={async () => {
        const result = await documentLinkAction(doc.id, "attachment").catch(() => null);
        if (!result?.ok) {
          onError(result?.error.message ?? "Couldn't open this file. Try again.");
          return;
        }
        const a = window.document.createElement("a");
        a.href = result.data.url;
        a.download = doc.fileName;
        a.rel = "noopener";
        window.document.body.appendChild(a);
        a.click();
        a.remove();
      }}
    >
      Download {doc.fileName}
    </button>
  );
}

function Result({ r, firstName, onError, testId }: { r: ResultView; firstName: string; onError: (m: string) => void; testId: string }) {
  const summary = assessmentSummary(r.assessment, r.fields);
  return (
    <div data-testid={testId}>
      {summary ? <p className="whitespace-pre-wrap break-words text-[15px] font-semibold">{summary}</p> : null}
      {r.notes ? <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px]">{r.notes}</p> : null}
      {r.document ? <FileButton document={r.document} onError={onError} /> : null}
      <p className="mt-0.5 text-sm tabular-nums text-text-muted" data-testid="assessment-source">
        {sourceLine(r, firstName)}
      </p>
    </div>
  );
}

type Editing = { assessment: AssessmentKey | null; defaults: Record<string, string>; correcting: boolean; corrects: string | null };

/** E04-REQ-35: record a new result, or correct one (the new one supersedes it). */
function RecordDialog({ applicationId, editing, onClose, firstName }: { applicationId: string; editing: Editing; onClose: () => void; firstName: string }) {
  const [assessment, setAssessment] = useState<AssessmentKey | null>(editing.assessment);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { ref: form, changed, onChange } = useFormChanged();
  useUnsavedGuard((changed || assessment !== editing.assessment) && !pending, "Discard this unsaved result?");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assessment || !form.current) {
      setError("Choose an assessment.");
      return;
    }
    const fields = assessmentValues(form.current);
    startTransition(async () => {
      try {
        const result = await recordAssessmentAction(applicationId, assessment, fields, editing.corrects);
        if (result.ok) {
          announceSaved(editing.correcting ? `Corrected ${firstName}'s ${assessmentLabel(assessment)} result.` : `Recorded ${firstName}'s ${assessmentLabel(assessment)} result.`);
          onClose();
          return;
        }
        setErrors(result.error.fields ?? {});
        setError(result.error.message);
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <form ref={form} onChange={onChange} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {editing.correcting ? (
        <p className="text-sm text-text-muted">The corrected result replaces the current one (keeping its file); the current one stays under Earlier.</p>
      ) : (
        <div>
          <label htmlFor="record-assessment" className="mb-1 block text-sm font-semibold">
            Assessment
          </label>
          <select
            id="record-assessment"
            value={assessment ?? ""}
            onChange={(e) => {
              setErrors({});
              setError(null);
              setAssessment(isAssessmentKey(e.target.value) ? e.target.value : null);
            }}
            className="block min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-charcoal"
          >
            <option value="">Choose…</option>
            {assessmentKeys.map((k) => (
              <option key={k} value={k}>
                {assessmentLabel(k)}
              </option>
            ))}
          </select>
        </div>
      )}
      {assessment ? <OneAssessment key={assessment} assessment={assessment} idPrefix="record" errors={errors} defaults={editing.defaults} /> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || !assessment}>
          {pending ? "Saving…" : editing.correcting ? "Save correction" : "Record result"}
        </button>
      </div>
    </form>
  );
}

/**
 * E04-REQ-34..36 (OKR-3): the profile's Assessments card. One entry per
 * assessment (and per "Other" name): the current result with its source and
 * date, its notes and file (a 5-minute link), and earlier results under
 * "Earlier". With `candidate_step.manage`, Record result and Correct (a
 * correction supersedes, never edits); interviewers read only. Results are
 * plain text; nothing scores or ranks candidates (PRD Never).
 */
export function AssessmentsCard({
  applicationId,
  results,
  canManage,
  firstName,
}: {
  applicationId: string;
  results: ResultView[];
  canManage: boolean;
  firstName: string;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = groupsOf(results);
  if (groups.length === 0 && !canManage) return null;
  return (
    <div data-testid="assessments-card">
      <div className="flex items-center justify-between gap-2">
        <h4 className="m-0 text-[15px]">Assessment results</h4>
        {canManage ? (
          <button type="button" className={secondaryButton} onClick={() => setEditing({ assessment: null, defaults: {}, correcting: false, corrects: null })}>
            Record result
          </button>
        ) : null}
      </div>
      {groups.length === 0 ? <p className="mt-2 text-sm text-text-muted">No assessment results yet.</p> : null}
      <ul className="m-0 list-none p-0">
        {groups.map((g) => {
          const title = assessmentTitle(g.assessment, (g.current ?? g.earlier[0])?.otherName ?? null);
          return (
            <li key={g.key} className="border-b border-divider py-3 last:border-b-0" data-testid="assessment-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="min-w-0 break-words" data-testid="assessment-title">
                  {title}
                  {g.assessment === "other" ? <span className="text-sm font-normal text-text-muted"> · Other</span> : null}
                </b>
                {canManage && g.current ? (
                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={() =>
                      setEditing({
                        assessment: g.assessment,
                        defaults: assessmentFormValues(g.assessment, g.current!.otherName, g.current!.fields, g.current!.notes),
                        correcting: true,
                        corrects: g.current!.id,
                      })
                    }
                  >
                    Correct
                  </button>
                ) : null}
              </div>
              {g.current ? <Result r={g.current} firstName={firstName} onError={setError} testId="assessment-current" /> : null}
              {g.earlier.length > 0 ? (
                <details className="mt-2" data-testid="assessment-earlier">
                  <summary className="text-sm font-semibold">Earlier ({g.earlier.length})</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    {g.earlier.map((r) => (
                      <div key={r.id} className="border-l-2 border-divider pl-2">
                        <Result r={r} firstName={firstName} onError={setError} testId="assessment-earlier-result" />
                        {r.supersededAt ? <p className="text-sm tabular-nums text-text-muted">Replaced {formatDay(r.supersededAt)}</p> : null}
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.correcting && editing.assessment ? `Correct ${assessmentLabel(editing.assessment)} result` : "Record an assessment result"}
        testId="assessment-dialog"
      >
        {editing ? <RecordDialog applicationId={applicationId} editing={editing} onClose={() => setEditing(null)} firstName={firstName} /> : null}
      </Dialog>
    </div>
  );
}
