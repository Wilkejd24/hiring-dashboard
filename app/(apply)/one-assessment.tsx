"use client";

// The fields of one assessment with its result file, notes and Clear button.

import { useEffect, useRef, useState } from "react";
import { RESULT_FILE_ACCEPT, RESULT_FILE_HINT } from "@/data/core/document-types";
import { ASSESSMENT_NOTES_MAX, assessmentField, assessmentFileField, assessmentLabel, type AssessmentKey } from "@/data/hiring/assessments";
import { initialPicks, summaryOf, type Picks } from "./assessment-picks";
import type { AssessmentProps } from "./assessment-fields";
import { CliftonStrengthsFields } from "./clifton-strengths-fields";
import { DiscFields } from "./disc-fields";
import { EnneagramFields } from "./enneagram-fields";
import { FieldError } from "./field-error";
import { control, fileControl, labelClass } from "./field-styles";
import { OtherAssessmentFields } from "./other-assessment-fields";
import { WorkingGeniusFields } from "./working-genius-fields";

/** The fields of one assessment, without a frame. `onPicks` reports what is filled in (for the card's summary). */
export function OneAssessment({
  assessment,
  idPrefix,
  errors,
  defaults = {},
  withFiles = false,
  withNotes = true,
  onPicks,
}: AssessmentProps & { assessment: AssessmentKey; onPicks?: (summary: string | null) => void }) {
  const id = (field: string) => `${idPrefix}-${assessment}-${field}`;
  const name = (field: string) => assessmentField(assessment, field);
  const err = (field: string) => errors[name(field)];
  const errId = (field: string) => `${id(field)}-error`;
  // Without the Notes field, a drafted note is not shown or sent, so it must not count as "Added" either.
  const [p, setP] = useState<Picks>(() => ({ ...initialPicks(assessment, defaults), ...(withNotes ? {} : { notes: "" }) }));
  const update = (patch: Partial<Picks>) => setP((prev) => ({ ...prev, ...patch }));
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  useEffect(() => {
    onPicks?.(summaryOf(assessment, p));
    // After a change made by a button (Clear) or a reset that a click implied, tell the form so a draft
    // writer listening to `input` (on /my) saves what is now shown.
    if (first.current) first.current = false;
    else root.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [assessment, p, onPicks]);

  function clearAll() {
    if (fileInput.current) fileInput.current.value = "";
    setP(initialPicks(assessment, {}));
  }
  const filled = summaryOf(assessment, p) !== null || p.name !== "" || p.result !== "" || p.notes !== "";

  const fields = { assessment, p, update, id, name, err, errId };
  let body: React.ReactNode = null;
  switch (assessment) {
    case "enneagram":
      body = <EnneagramFields {...fields} />;
      break;
    case "disc":
      body = <DiscFields {...fields} />;
      break;
    case "working_genius":
      body = <WorkingGeniusFields {...fields} />;
      break;
    case "clifton_strengths":
      body = <CliftonStrengthsFields {...fields} />;
      break;
    case "other":
      body = <OtherAssessmentFields {...fields} />;
      break;
  }

  const fileErr = errors[assessmentFileField(assessment)];
  return (
    <div ref={root} className="flex flex-col gap-4" data-testid={`assessment-fields-${assessment}`}>
      {body}
      {withFiles ? (
        <div className="rounded-(--radius) bg-surface-subtle px-3 py-2.5">
          <label htmlFor={id("file")} className={labelClass}>
            Result file <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <p id={`${id("file")}-hint`} className="mb-2 text-sm text-text-muted">
            Or upload your report. {RESULT_FILE_HINT}.
          </p>
          <input
            id={id("file")}
            name={assessmentFileField(assessment)}
            ref={fileInput}
            type="file"
            accept={RESULT_FILE_ACCEPT}
            className={fileControl}
            onChange={(e) => update({ file: (e.target.files?.length ?? 0) > 0 })}
            aria-invalid={fileErr ? true : undefined}
            aria-describedby={[`${id("file")}-hint`, fileErr ? `${id("file")}-error` : null].filter(Boolean).join(" ")}
          />
          <FieldError id={`${id("file")}-error`} message={fileErr} />
        </div>
      ) : null}
      {withNotes ? (
        <div>
          <label htmlFor={id("notes")} className={labelClass}>
            Notes <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <textarea
            id={id("notes")}
            name={name("notes")}
            rows={2}
            maxLength={ASSESSMENT_NOTES_MAX}
            value={p.notes}
            onChange={(e) => update({ notes: e.target.value })}
            className={control}
            aria-invalid={err("notes") ? true : undefined}
            aria-describedby={err("notes") ? errId("notes") : undefined}
          />
          <FieldError id={errId("notes")} message={err("notes")} />
        </div>
      ) : null}
      {filled ? (
        <div>
          <button type="button" onClick={clearAll} className="min-h-11 text-sm font-semibold text-accent underline-offset-4 hover:underline">
            Clear {assessmentLabel(assessment)}
          </button>
        </div>
      ) : null}
    </div>
  );
}
