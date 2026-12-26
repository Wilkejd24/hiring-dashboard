/** The candidate steps as cards in order, with the buttons that add a step. */
import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from "react";
import type { CandidateStep } from "@/data/hiring/setup-definition";
import { MAX_STEPS, moveStage, stepKindLabel } from "@/data/hiring/setup-text";
import { FieldError } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { newStep } from "./new-step";
import { StepCard } from "./step-card";

export function CandidateStepsList({
  listRef,
  steps,
  setSteps,
  draggingId,
  startDrag,
  pending,
  disabled,
  errors,
  touch,
  updateStep,
}: {
  listRef: RefObject<HTMLOListElement | null>;
  steps: CandidateStep[];
  setSteps: Dispatch<SetStateAction<CandidateStep[]>>;
  draggingId: string | null;
  startDrag: (e: ReactPointerEvent<HTMLSpanElement>, step: CandidateStep) => void;
  pending: boolean;
  disabled: boolean;
  errors: Record<string, string>;
  touch: (structural?: boolean) => void;
  updateStep: (index: number, next: CandidateStep, structural?: boolean) => void;
}) {
  return (
    <>
      <p className="mt-1 text-sm text-text-muted">
        Applicants see these steps, in order, before they apply. You send each step from the candidate&apos;s profile, or it opens right after
        applying.
      </p>

      <ol ref={listRef} className="mt-3 flex flex-col gap-2" aria-label="Candidate steps in order">
        {steps.map((step, i) => (
          <StepCard
            key={step.id}
            step={step}
            index={i}
            count={steps.length}
            dragging={draggingId === step.id}
            pending={pending}
            disabled={disabled}
            errors={errors}
            onStartDrag={startDrag}
            onMove={(by) => {
              touch(true);
              setSteps((all) => moveStage(all, i, i + by));
            }}
            onRemove={() => {
              touch(true);
              setSteps((all) => all.filter((s) => s.id !== step.id));
            }}
            onChange={(next, structural) => updateStep(i, next, structural)}
          />
        ))}
      </ol>
      {steps.length === 0 ? <p className="mt-2 text-sm text-text-muted">No steps yet.</p> : null}
      <FieldError id="steps-error" message={errors.candidateSteps} />
      <div className="mt-2 flex flex-wrap gap-2">
        {(["questionnaire", "intro_video", "assessments"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className={secondaryButton}
            disabled={disabled || steps.length >= MAX_STEPS}
            onClick={() => {
              touch(true);
              setSteps((all) => [...all, newStep(kind, all)]);
            }}
          >
            + {stepKindLabel(kind)}
          </button>
        ))}
      </div>
    </>
  );
}
