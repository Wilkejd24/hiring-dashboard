/** The fields of one question, on the application form or in a questionnaire step. */
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { QUESTION_HELP_MAX, QUESTION_LABEL_MAX } from "@/data/hiring/setup-text";
import { input } from "@/components/controls/styles";
import { FieldError } from "@/components/forms/form-messages";
import { RowButtons } from "./row-buttons";

const smallInput = input;

/** One question's fields (label, help, required and, in a questionnaire, long). `prefix` is its field key. */
export function QuestionFields<Q extends FormQuestion & { long?: boolean }>({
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
