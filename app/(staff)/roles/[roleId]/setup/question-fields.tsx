/** The fields of one question, on the application form or in a questionnaire step. */
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { DEFAULT_VIDEOS, MAX_VIDEOS, QUESTION_HELP_MAX, QUESTION_LABEL_MAX } from "@/data/hiring/setup-text";
import { input, select } from "@/components/controls/styles";
import { FieldError } from "@/components/forms/form-messages";
import { RowButtons } from "./row-buttons";

const smallInput = input;

/** One question's fields (label, help, required and, in a questionnaire, long; for videos, how many). `prefix` is its field key. */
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
  const videos = question.kind === "videos";
  return (
    <li className="rounded-(--radius) border border-border bg-surface p-2.5" data-testid="question-row">
      <div className="flex items-start gap-2">
        <span className="w-5 pt-2 text-xs font-semibold tabular-nums text-text-muted">{index + 1}</span>
        <div className="min-w-0 flex-1">
          {videos ? <p className="m-0 mb-1 text-sm font-semibold text-text-muted">Video links</p> : null}
          <label htmlFor={`${id}-label`} className="sr-only">
            {videos ? `What to ask for, question ${index + 1}` : `Question ${index + 1}`}
          </label>
          <input
            id={`${id}-label`}
            type="text"
            placeholder={videos ? "What to ask for" : "Question"}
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
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {videos ? (
              <label className="flex items-center gap-1.5">
                How many at most
                <select
                  className={`${select} w-auto! pr-9!`}
                  value={question.maxVideos ?? DEFAULT_VIDEOS}
                  disabled={disabled}
                  onChange={(e) => onChange({ ...question, maxVideos: Number(e.target.value) })}
                >
                  {Array.from({ length: MAX_VIDEOS }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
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
