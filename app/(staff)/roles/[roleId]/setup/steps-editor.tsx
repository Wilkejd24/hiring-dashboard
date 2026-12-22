"use client";

import { useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import type { RoleStatus } from "@/src/hiring/model";
import { stepKindLabel, type StepKind } from "@/src/hiring/setup-text";
import {
  MAX_FORM_QUESTIONS,
  MAX_STEP_QUESTIONS,
  MAX_STEPS,
  moveStage,
  QUESTION_HELP_MAX,
  QUESTION_LABEL_MAX,
  STEP_INSTRUCTIONS_MAX,
  STEP_TITLE_MAX,
  type CandidateStep,
  type FormQuestion,
  type StepQuestion,
} from "@/src/hiring/setup-definition";
import { input } from "@/app/ui/styles";
import { saveStepsAction } from "../../step-actions";
import {
  ErrorBox,
  FieldError,
  inputClass,
  primaryButton,
  secondaryButton,
  textButton,
  useUnsavedGuard,
} from "../../ui";
import { ArrowDown, ArrowUp, GripVertical, X } from "./row-icons";
import { useStepSaver } from "./setup-steps";
import {
  OlderCopyNote,
  RestoredNote,
  SaveProblemText,
  saveProblem,
  useKeptChanges,
  type SaveProblem,
} from "../../../kept-changes";

const DISCARD = "Discard your step changes?";

const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-(--radius) border border-border-strong bg-surface text-text enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40 max-[759px]:size-11";
const smallInput = input;

const DEFAULT_TITLES: Record<StepKind, string> = { questionnaire: "Questionnaire", intro_video: "Intro video", assessments: "Assessments" };

function newQuestion(): StepQuestion {
  return { id: crypto.randomUUID(), label: "", help: "", required: false, long: false };
}

function newStep(kind: StepKind, taken: CandidateStep[]): CandidateStep {
  const used = new Set(taken.map((s) => s.title.toLowerCase()));
  let title = DEFAULT_TITLES[kind];
  for (let i = 2; used.has(title.toLowerCase()); i++) title = `${DEFAULT_TITLES[kind]} ${i}`;
  const base = { id: crypto.randomUUID(), title, instructions: "", openOnApply: false };
  return kind === "questionnaire" ? { ...base, kind, questions: [newQuestion()] } : { ...base, kind };
}

const snapshot = (formQuestions: FormQuestion[], steps: CandidateStep[]) => JSON.stringify({ formQuestions, steps });

/** Up/down/remove buttons for one row. */
function RowButtons({ name, index, count, disabled, onMove, onRemove }: {
  name: string;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <span className="flex gap-1">
      <button type="button" className={iconButton} aria-label={`Move ${name} up`} disabled={disabled || index === 0} onClick={() => onMove(-1)}>
        <ArrowUp />
      </button>
      <button type="button" className={iconButton} aria-label={`Move ${name} down`} disabled={disabled || index === count - 1} onClick={() => onMove(1)}>
        <ArrowDown />
      </button>
      <button type="button" className={iconButton} aria-label={`Remove ${name}`} disabled={disabled} onClick={onRemove}>
        <X />
      </button>
    </span>
  );
}

/** One question's fields (label, help, required and, in a questionnaire, long). `prefix` is its field key. */
function QuestionFields<Q extends FormQuestion & { long?: boolean }>({
  question,
  index,
  count,
  prefix,
  errors,
  disabled,
  withLength,
  onChange,
  onMove,
  onRemove,
}: {
  question: Q;
  index: number;
  count: number;
  prefix: string;
  errors: Record<string, string>;
  disabled: boolean;
  withLength: boolean;
  onChange: (next: Q) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const id = `${prefix}`.replace(/\./g, "-");
  const labelError = errors[`${prefix}.label`];
  const helpError = errors[`${prefix}.help`];
  return (
    <li className="rounded-(--radius) border border-border bg-surface p-2.5" data-testid="question-row">
      <div className="flex items-start gap-2">
        <span className="w-5 pt-2 text-xs font-semibold tabular-nums text-text-muted">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <label htmlFor={`${id}-label`} className="sr-only">
            Question {index + 1}
          </label>
          <input
            id={`${id}-label`}
            type="text"
            placeholder="Question"
            value={question.label}
            maxLength={QUESTION_LABEL_MAX}
            disabled={disabled}
            onChange={(e) => onChange({ ...question, label: e.target.value })}
            aria-invalid={labelError ? true : undefined}
            aria-describedby={labelError ? `${id}-label-error` : undefined}
            className={smallInput}
          />
          <FieldError id={`${id}-label-error`} message={labelError} />
          <label htmlFor={`${id}-help`} className="sr-only">
            Help text for question {index + 1}
          </label>
          <input
            id={`${id}-help`}
            type="text"
            placeholder="Help text (optional)"
            value={question.help}
            maxLength={QUESTION_HELP_MAX}
            disabled={disabled}
            onChange={(e) => onChange({ ...question, help: e.target.value })}
            className={`${smallInput} mt-1.5 text-sm`}
          />
          <FieldError id={`${id}-help-error`} message={helpError} />
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={question.required} disabled={disabled} onChange={(e) => onChange({ ...question, required: e.target.checked })} />
              Required
            </label>
            {withLength ? (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={Boolean(question.long)} disabled={disabled} onChange={(e) => onChange({ ...question, long: e.target.checked })} />
                Long answer
              </label>
            ) : null}
          </div>
        </div>
        <RowButtons name={question.label || `question ${index + 1}`} index={index} count={count} disabled={disabled} onMove={onMove} onRemove={onRemove} />
      </div>
    </li>
  );
}

/**
 * E04-REQ-22..24, 26 (AD-E4-6): the Steps editor on the Setup tab. The
 * role's candidate steps (questionnaire, intro video, assessments: add,
 * remove, rename, describe, reorder by ↑/↓ or drag, open right after
 * applying) and the application form's own short questions. Changes wait for
 * Save steps; past Draft saving makes the next setup version (AD-5). Only the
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
  const [draggingId, setDraggingId] = useState<string | null>(null);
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
          setMessage(result.data.changed ? (draft ? "Saved." : `Saved as setup version ${result.data.version}.`) : "No changes to save.");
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

  /** Drag a step card by its handle, as in the stage editor: the card follows the pointer; Esc restores. */
  function startDrag(e: ReactPointerEvent<HTMLSpanElement>, step: CandidateStep) {
    if (e.button !== 0 || pending || draggingId) return;
    e.preventDefault();
    const pointerId = e.pointerId;
    const start = steps;
    let order = steps;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const rows = Array.from(list.current?.querySelectorAll('[data-testid="step-card"]') ?? []);
      const from = order.findIndex((s) => s.id === step.id);
      const above = rows.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      const to = above === -1 ? order.length - 1 : above > from ? above - 1 : above;
      if (to === from) return;
      order = moveStage(order, from, to);
      const next = order;
      flushSync(() => setSteps(next));
    };
    const stop = () => {
      document.documentElement.classList.remove("stage-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      setDraggingId(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      stop();
      touch(true);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      stop();
      setSteps(start);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      stop();
      setSteps(start);
    };
    document.documentElement.classList.add("stage-dragging");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    setDraggingId(step.id);
  }

  const disabled = !editable || pending;

  if (!editable) {
    return (
      <div data-testid="steps-editor">
        {part === "steps" ? (
          <>
        {savedSteps.length === 0 ? (
          <p className="text-sm text-text-muted">No steps.</p>
        ) : (
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-base" data-testid="steps-readonly">
            {savedSteps.map((s) => (
              <li key={s.id}>
                <b>{s.title}</b> <span className="text-sm text-text-muted">· {stepKindLabel(s.kind)}</span>
                {s.kind === "questionnaire" ? <span className="text-sm text-text-muted"> · {s.questions.length} questions</span> : null}
                {s.openOnApply ? <span className="text-sm text-text-muted"> · opens on apply</span> : null}
              </li>
            ))}
          </ol>
        )}
          </>
        ) : (
          <>
        <h4 className="m-0">Questions on the application form</h4>
        {savedQuestions.length === 0 ? (
          <p className="mt-2 text-sm text-text-muted">None.</p>
        ) : (
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-base">
            {savedQuestions.map((q) => (
              <li key={q.id}>
                {q.label}
                {q.required ? <span className="text-sm text-text-muted"> · required</span> : null}
              </li>
            ))}
          </ol>
        )}
          </>
        )}
      </div>
    );
  }

  return (
    <div data-testid="steps-editor">
      {kept.restored ? <RestoredNote onDiscard={discard} /> : null}
      <OlderCopyNote kept={kept} />
      {part === "steps" ? (
        <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="rounded-full bg-neutral-bg px-2 py-0.5 text-xs font-semibold text-neutral-text" data-testid="steps-version">
          Setup version {currentVersion}
        </span>
      </div>
      <p className="mt-1 text-sm text-text-muted">
        Applicants see these steps, in order, before they apply. You send each step from the candidate&apos;s profile, or it opens right after
        applying.
      </p>

      <ol ref={list} className="mt-3 flex flex-col gap-2" aria-label="Candidate steps in order">
        {steps.map((step, i) => {
          const prefix = `candidateSteps.${i}`;
          const id = `step-${step.id}`;
          return (
            <li
              key={step.id}
              className={`rounded-(--radius) border border-border p-3 ${draggingId === step.id ? "bg-accent-soft shadow-pop" : "bg-surface"}`}
              data-testid="step-card"
            >
              <div className="flex items-center gap-2">
                {steps.length > 1 && !pending ? (
                  <span
                    aria-hidden="true"
                    data-testid="step-drag-handle"
                    title="Drag to reorder"
                    className={`inline-flex w-5 touch-none justify-center text-text-faint select-none hover:text-text-muted ${draggingId === step.id ? "cursor-grabbing" : "cursor-grab"}`}
                    onPointerDown={(e) => startDrag(e, step)}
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
                  count={steps.length}
                  disabled={disabled}
                  onMove={(by) => {
                    touch(true);
                    setSteps((all) => moveStage(all, i, i + by));
                  }}
                  onRemove={() => {
                    touch(true);
                    setSteps((all) => all.filter((s) => s.id !== step.id));
                  }}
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
                onChange={(e) => updateStep(i, { ...step, title: e.target.value })}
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
                onChange={(e) => updateStep(i, { ...step, instructions: e.target.value })}
                className={inputClass}
              />
              <FieldError id={`${id}-instructions-error`} message={errors[`${prefix}.instructions`]} />
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={step.openOnApply} disabled={disabled} onChange={(e) => updateStep(i, { ...step, openOnApply: e.target.checked })} />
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
                        onChange={(next) => updateStep(i, { ...step, questions: step.questions.map((x, k) => (k === j ? next : x)) })}
                        onMove={(by) => updateStep(i, { ...step, questions: moveStage(step.questions, j, j + by) }, true)}
                        onRemove={() => updateStep(i, { ...step, questions: step.questions.filter((x) => x.id !== q.id) }, true)}
                      />
                    ))}
                  </ol>
                  <FieldError id={`${id}-questions-error`} message={errors[`${prefix}.questions`]} />
                  <button
                    type="button"
                    className={`${secondaryButton} mt-2`}
                    disabled={disabled || step.questions.length >= MAX_STEP_QUESTIONS}
                    onClick={() => updateStep(i, { ...step, questions: [...step.questions, newQuestion()] }, true)}
                  >
                    + Add question
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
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
      ) : (
        <>
      <h4 className="m-0">Questions on the application form</h4>
      <p className="mt-1 text-sm text-text-muted">Up to {MAX_FORM_QUESTIONS} short questions, asked when someone applies online.</p>
      <ol className="mt-2 flex flex-col gap-1.5" aria-label="Form questions in order">
        {questions.map((q, j) => (
          <QuestionFields<FormQuestion>
            key={q.id}
            question={q}
            index={j}
            count={questions.length}
            prefix={`formQuestions.${j}`}
            errors={errors}
            disabled={disabled}
            withLength={false}
            onChange={(next) => {
              touch();
              setQuestions((all) => all.map((x, k) => (k === j ? next : x)));
            }}
            onMove={(by) => {
              touch(true);
              setQuestions((all) => moveStage(all, j, j + by));
            }}
            onRemove={() => {
              touch(true);
              setQuestions((all) => all.filter((x) => x.id !== q.id));
            }}
          />
        ))}
      </ol>
      <FieldError id="form-questions-error" message={errors.formQuestions} />
      <button
        type="button"
        className={`${secondaryButton} mt-2`}
        disabled={disabled || questions.length >= MAX_FORM_QUESTIONS}
        onClick={() => {
          touch(true);
          setQuestions((all) => [...all, { id: crypto.randomUUID(), label: "", help: "", required: false }]);
        }}
      >
        + Add form question
      </button>

        </>
      )}
      {error ? (
        <div className="mt-3">
          <ErrorBox>{typeof error === "string" ? error : <SaveProblemText problem={error} />}</ErrorBox>
        </div>
      ) : null}

      {dirty ? (
        <>
          {!draft ? (
            <div
              className="mt-4 rounded-(--radius) border border-warning-text/25 border-l-4 border-l-warning-text bg-warning-bg px-3 py-2.5 text-sm text-text"
              data-testid="steps-version-banner"
            >
              You have unsaved step changes. Saving creates <b>setup version {currentVersion + 1}</b>. The {applicationCount}{" "}
              {applicationCount === 1 ? "candidate" : "candidates"} already in this role keep version {currentVersion}.
            </div>
          ) : null}
          <div className="mt-2.5 flex gap-2">
            {!draft ? (
              <button type="button" className={primaryButton} disabled={pending} onClick={() => void save()}>
                {pending ? `Save ${part === "steps" ? "steps" : "questions"}…` : `Save ${part === "steps" ? "steps" : "questions"}`}
              </button>
            ) : null}
            <button type="button" className={textButton} disabled={pending} onClick={discard}>
              Discard changes
            </button>
          </div>
        </>
      ) : null}
      <p role="status" aria-live="polite" className="mt-2 text-sm" data-testid="steps-status">
        {message}
      </p>
    </div>
  );
}
