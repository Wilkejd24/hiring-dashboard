// The application form's card for the role's own questions.

import { answerField } from "@/data/hiring/answers";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { SHORT_ANSWER_MAX } from "@/data/hiring/setup-text";
import { FieldError } from "@/components/assessments/field-error";
import { control as input, labelClass as label } from "@/components/assessments/field-styles";
import { section, sectionTitle } from "./application-section-styles";
import type { Fields } from "./check-application";
import { Required } from "./required-mark";
import { VideoQuestion } from "./video-question";

export function ApplicationQuestionsSection({
  formQuestions,
  fields,
  describedBy,
  onRemoveRow,
}: {
  formQuestions: FormQuestion[];
  fields: Fields;
  /** The ids a field is described by: its hint, and its message when it has one. */
  describedBy: (key: string, hint?: string) => string | undefined;
  onRemoveRow: (keys: string[]) => void;
}) {
  return (
    <section className={section} data-testid="apply-questions">
      <h2 id="questions-title" className={sectionTitle}>
        Application questions
      </h2>
      <div className="flex flex-col gap-4">
        {formQuestions.map((q) => {
          if (q.kind === "videos") return <VideoQuestion key={q.id} question={q} fields={fields} describedBy={describedBy} onRemoveRow={onRemoveRow} />;
          const key = answerField(q.id);
          const id = `apply-${key}`;
          return (
            <div key={q.id} data-testid="form-question">
              <label htmlFor={id} className={label}>
                {q.label} {q.required ? <Required /> : <span className="font-normal text-text-muted">(optional)</span>}
              </label>
              <textarea
                id={id}
                name={key}
                rows={2}
                required={q.required}
                maxLength={SHORT_ANSWER_MAX}
                className={input}
                aria-invalid={fields[key] ? true : undefined}
                aria-describedby={describedBy(key, q.help ? `${id}-help` : undefined)}
              />
              {q.help ? (
                <p id={`${id}-help`} className="mt-1 text-sm text-text-muted">
                  {q.help}
                </p>
              ) : null}
              <FieldError id={`${key}-error`} message={fields[key]} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
