/** The application form's own short questions, with the button that adds one. */
import type { Dispatch, SetStateAction } from "react";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { MAX_FORM_QUESTIONS, moveStage } from "@/data/hiring/setup-text";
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
  );
}
