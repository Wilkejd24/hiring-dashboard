/** One candidate step's card: drag handle, buttons, title, instructions and, for a questionnaire, its questions. */
import type { PointerEvent as ReactPointerEvent } from "react";
import type { CandidateStep, StepQuestion } from "@/data/hiring/setup-definition";
import { MAX_STEP_QUESTIONS, moveStage, STEP_INSTRUCTIONS_MAX, STEP_TITLE_MAX, stepKindLabel } from "@/data/hiring/setup-text";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass, secondaryButton } from "@/components/controls/styles";
import { newQuestion } from "./new-step";
import { QuestionFields } from "./question-fields";
import { RowButtons } from "./row-buttons";
import { GripVertical } from "./row-icons";

export function StepCard({
  step,
  index: i,
  count,
  dragging,
  pending,
  disabled,
  errors,
  onStartDrag,
  onMove,
  onRemove,
  onChange,
}: {
  step: CandidateStep;
  index: number;
  count: number;
  dragging: boolean;
  pending: boolean;
  disabled: boolean;
  errors: Record<string, string>;
  onStartDrag: (e: ReactPointerEvent<HTMLSpanElement>, step: CandidateStep) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  /** `structural`: a question was added, removed or reordered. */
  onChange: (next: CandidateStep, structural?: boolean) => void;
}) {
  const prefix = `candidateSteps.${i}`;
  const id = `step-${step.id}`;
  return (
    <li
      className={`rounded-(--radius) border border-border p-3 ${dragging ? "bg-accent-soft shadow-pop" : "bg-surface"}`}
      data-testid="step-card"
    >
      <div className="flex items-center gap-2">
        {count > 1 && !pending ? (
          <span
            aria-hidden="true"
            data-testid="step-drag-handle"
            title="Drag to reorder"
            className={`inline-flex w-5 touch-none justify-center text-text-faint select-none hover:text-text-muted ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
            onPointerDown={(e) => onStartDrag(e, step)}
          >
            <GripVertical size={18} />
          </span>
        ) : (
          <span aria-hidden="true" className="w-5" />
        )}
        <span className="w-5 text-xs font-semibold tabular-nums text-text-muted">{i + 1}</span>
        <span className="rounded-full bg-neutral-bg px-2 py-0.5 text-xs font-semibold text-neutral-text">{stepKindLabel(step.kind)}</span>
        <span className="flex-1" />
        <RowButtons
          name={step.title || `step ${i + 1}`}
          index={i}
          count={count}
          disabled={disabled}
          onMove={onMove}
          onRemove={onRemove}
        />
      </div>
      <label htmlFor={`${id}-title`} className="mb-1 mt-2 block text-sm font-semibold">
        Title
      </label>
      <input
        id={`${id}-title`}
        type="text"
        value={step.title}
        maxLength={STEP_TITLE_MAX}
        disabled={disabled}
        onChange={(e) => onChange({ ...step, title: e.target.value })}
        aria-invalid={errors[`${prefix}.title`] ? true : undefined}
        className={inputClass}
      />
      <FieldError id={`${id}-title-error`} message={errors[`${prefix}.title`]} />
      <label htmlFor={`${id}-instructions`} className="mb-1 mt-2 block text-sm font-semibold">
        Instructions <span className="font-normal text-text-muted">(optional)</span>
      </label>
      <textarea
        id={`${id}-instructions`}
        rows={2}
        value={step.instructions}
        maxLength={STEP_INSTRUCTIONS_MAX}
        disabled={disabled}
        onChange={(e) => onChange({ ...step, instructions: e.target.value })}
        className={inputClass}
      />
      <FieldError id={`${id}-instructions-error`} message={errors[`${prefix}.instructions`]} />
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={step.openOnApply} disabled={disabled} onChange={(e) => onChange({ ...step, openOnApply: e.target.checked })} />
        Open right after applying
      </label>
      {step.kind === "intro_video" ? <p className="mt-1 text-sm text-text-muted">The applicant sends an https link to their video and a note.</p> : null}
      {step.kind === "assessments" ? (
        <p className="mt-1 text-sm text-text-muted">The applicant records any of Enneagram, DISC, Working Genius, CliftonStrengths or Other, the same for every role.</p>
      ) : null}

      {step.kind === "questionnaire" ? (
        <div className="mt-3">
          <p className="text-sm font-semibold">Questions</p>
          <ol className="mt-1.5 flex flex-col gap-1.5">
            {step.questions.map((q, j) => (
              <QuestionFields<StepQuestion>
                key={q.id}
                question={q}
                index={j}
                count={step.questions.length}
                prefix={`${prefix}.questions.${j}`}
                errors={errors}
                disabled={disabled}
                withLength
                onChange={(next) => onChange({ ...step, questions: step.questions.map((x, k) => (k === j ? next : x)) })}
                onMove={(by) => onChange({ ...step, questions: moveStage(step.questions, j, j + by) }, true)}
                onRemove={() => onChange({ ...step, questions: step.questions.filter((x) => x.id !== q.id) }, true)}
              />
            ))}
          </ol>
          <FieldError id={`${id}-questions-error`} message={errors[`${prefix}.questions`]} />
          <button
            type="button"
            className={`${secondaryButton} mt-2`}
            disabled={disabled || step.questions.length >= MAX_STEP_QUESTIONS}
            onClick={() => onChange({ ...step, questions: [...step.questions, newQuestion()] }, true)}
          >
            + Add question
          </button>
        </div>
      ) : null}
    </li>
  );
}
