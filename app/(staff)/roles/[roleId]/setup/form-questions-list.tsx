/** The application form's own questions, with the buttons that add one: answered in words, or with video links. */
import type { Dispatch, SetStateAction } from "react";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { DEFAULT_VIDEOS, MAX_FORM_QUESTIONS, moveStage, VIDEOS_LABEL } from "@/data/hiring/setup-text";
import { FieldError } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { QuestionFields } from "./question-fields";

export function FormQuestionsList({
  questions,
  setQuestions,
  disabled,
  errors,
  touch,
}: {
  questions: FormQuestion[];
  setQuestions: Dispatch<SetStateAction<FormQuestion[]>>;
  disabled: boolean;
  errors: Record<string, string>;
  touch: (structural?: boolean) => void;
}) {
  const full = disabled || questions.length >= MAX_FORM_QUESTIONS;
  const add = (more: Partial<FormQuestion>) => {
    touch(true);
    setQuestions((all) => [...all, { id: crypto.randomUUID(), label: "", help: "", required: false, ...more }]);
  };
  return (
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
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={secondaryButton} disabled={full} onClick={() => add({})}>
          + Add form question
        </button>
        <button type="button" className={secondaryButton} disabled={full} onClick={() => add({ kind: "videos", label: VIDEOS_LABEL, maxVideos: DEFAULT_VIDEOS })}>
          + Ask for videos
        </button>
      </div>
    </>
  );
}
