"use client";

import { useRef, useState, useTransition } from "react";
import type { RoleStatus } from "@/data/hiring/model";
import type { CandidateStep, FormQuestion } from "@/data/hiring/setup-definition";
import { saveStepsAction } from "../../step-actions";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { CandidateStepsList } from "./candidate-steps-list";
import { FormQuestionsList } from "./form-questions-list";
import { useStepSaver } from "./setup-steps";
import { StepsReadonly } from "./steps-readonly";
import { StepsUnsavedBar } from "./steps-unsaved-bar";
import { useStepDrag } from "./use-step-drag";
import { OlderCopyNote, RestoredNote, useKeptChanges } from "@/components/unsaved-work/kept-changes";
import { SaveProblemText, saveProblem, type SaveProblem } from "@/components/unsaved-work/save-problem";

const DISCARD = "Discard your step changes?";

const snapshot = (formQuestions: FormQuestion[], steps: CandidateStep[]) => JSON.stringify({ formQuestions, steps });

/**
 * E04-REQ-22..24, 26 (AD-E4-6): the Steps editor on the Setup tab. The
 * role's candidate steps (questionnaire, intro video, assessments: add,
 * remove, rename, describe, reorder by ↑/↓ or drag, open right after
 * applying) and the application form's own short questions. Changes wait for
 * Save steps; past Draft, candidates keep the steps they were given (AD-5). Only the
 * steps and form questions are sent: the server keeps the stages as they are.
 * Interviewers and Filled roles see a read-only list.
 */
export function StepsEditor({
  part,
  roleId,
  status,
  version,
  formQuestions: savedQuestions,
  steps: savedSteps,
  applicationCount,
  editable,
  roleSavedAt,
}: {
  /** E07-REQ-124: step 4 edits the candidate steps, step 2 the form questions; each posts the other part as last saved. */
  part: "steps" | "questions";
  roleId: string;
  status: RoleStatus;
  version: number;
  formQuestions: FormQuestion[];
  steps: CandidateStep[];
  applicationCount: number;
  editable: boolean;
  roleSavedAt: number;
}) {
  const draft = status === "draft";
  const [saved, setSaved] = useState(() => snapshot(savedQuestions, savedSteps));
  const [questions, setQuestions] = useState<FormQuestion[]>(savedQuestions);
  const [steps, setSteps] = useState<CandidateStep[]>(savedSteps);
  const [savedVersion, setCurrentVersion] = useState(version);
  // A stage save makes a newer version too; show whichever is newest.
  const currentVersion = Math.max(version, savedVersion);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | SaveProblem | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const list = useRef<HTMLOListElement>(null);
  const dirty = snapshot(questions, steps) !== saved;
  useUnsavedGuard(dirty, DISCARD);
  // Unsaved questions or steps are kept on this device until they save (a failed save, a reload, an app update).
  const kept = useKeptChanges<FormQuestion[] | CandidateStep[]>({
    key: editable ? `role:${roleId}:${part}` : null,
    roleSavedAt,
    value: part === "questions" ? questions : steps,
    dirty,
    restore: (draft, apply) => {
      // An old or broken copy (not a list of objects with ids) is dropped rather than shown.
      if (!Array.isArray(draft) || !draft.every((item: unknown) => item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")) return false;
      if (part === "questions") {
        const all = draft as FormQuestion[];
        if (!all.every((q) => typeof q.label === "string" && typeof q.help === "string" && typeof q.required === "boolean")) return false;
        if (snapshot(all, steps) === saved) return false;
        if (apply) setQuestions(all);
      } else {
        const all = draft as CandidateStep[];
        if (!all.every((s) => typeof s.title === "string" && typeof s.kind === "string" && (s.kind !== "questionnaire" || Array.isArray(s.questions)))) return false;
        if (snapshot(questions, all) === saved) return false;
        if (apply) setSteps(all);
      }
      return true;
    },
  });

  /** Any edit clears the status line; adding, removing or reordering also clears field messages (their keys are positions). */
  function touch(structural = false) {
    setMessage("");
    if (structural) setErrors({});
  }

  function updateStep(index: number, next: CandidateStep, structural = false) {
    touch(structural);
    setSteps((all) => all.map((s, i) => (i === index ? next : s)));
  }

  /** Saves this step's part, the other part as last saved. Resolves true when stored, false when refused. */
  function save(): Promise<boolean> {
    setError(null);
    setErrors({});
    const last = JSON.parse(saved) as { formQuestions: FormQuestion[]; steps: CandidateStep[] };
    const posted = {
      formQuestions: part === "questions" ? questions : last.formQuestions,
      candidateSteps: part === "steps" ? steps : last.steps,
      version: currentVersion,
    };
    return new Promise<boolean>((resolve) => {
      startTransition(async () => {
        let result: Awaited<ReturnType<typeof saveStepsAction>>;
        try {
          result = await saveStepsAction(roleId, posted);
        } catch (failure) {
          setError(saveProblem(failure));
          resolve(false);
          return;
        }
        if (result.ok) {
          // Reset to what was stored (trimmed, defaults filled).
          setQuestions(result.data.formQuestions);
          setSteps(result.data.candidateSteps);
          setSaved(snapshot(result.data.formQuestions, result.data.candidateSteps));
          setCurrentVersion(result.data.version);
          setMessage(result.data.changed ? "Saved." : "No changes to save.");
          resolve(true);
        } else {
          setErrors(result.error.fields ?? {});
          setError(result.error.message);
          resolve(false);
        }
      });
    });
  }

  // E07-REQ-122: Save and continue saves only when something changed.
  useStepSaver(part, async () => (editable && dirty ? save() : true));

  function discard() {
    kept.discard();
    const parsed = JSON.parse(saved) as { formQuestions: FormQuestion[]; steps: CandidateStep[] };
    setQuestions(parsed.formQuestions);
    setSteps(parsed.steps);
    setErrors({});
    setError(null);
  }

  const { draggingId, startDrag } = useStepDrag({ list, steps, setSteps, pending, touch });

  const disabled = !editable || pending;

  if (!editable) return <StepsReadonly part={part} savedSteps={savedSteps} savedQuestions={savedQuestions} />;

  return (
    <div data-testid="steps-editor">
      {kept.restored ? <RestoredNote onDiscard={discard} /> : null}
      <OlderCopyNote kept={kept} />
      {part === "steps" ? (
        <CandidateStepsList
          listRef={list}
          steps={steps}
          setSteps={setSteps}
          draggingId={draggingId}
          startDrag={startDrag}
          pending={pending}
          disabled={disabled}
          errors={errors}
          touch={touch}
          updateStep={updateStep}
        />
      ) : (
        <FormQuestionsList questions={questions} setQuestions={setQuestions} disabled={disabled} errors={errors} touch={touch} />
      )}
      {error ? (
        <div className="mt-3">
          <ErrorBox>{typeof error === "string" ? error : <SaveProblemText problem={error} />}</ErrorBox>
        </div>
      ) : null}

      {dirty ? <StepsUnsavedBar part={part} draft={draft} applicationCount={applicationCount} pending={pending} onSave={save} onDiscard={discard} /> : null}
      <p role="status" aria-live="polite" className="mt-2 text-sm" data-testid="steps-status">
        {message}
      </p>
    </div>
  );
}
