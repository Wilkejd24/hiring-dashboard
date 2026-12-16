"use client";

import { ChevronDown } from "@/app/ui/icons";
import { RESULT_FILE_ACCEPT, RESULT_FILE_HINT } from "@/src/core/document-types";
import {
  ASSESSMENT_NOTES_MAX,
  assessmentField,
  assessmentFileField,
  assessmentKeys,
  assessmentLabel,
  assessmentSlot,
  CLIFTON_THEMES,
  CLIFTON_TOP,
  DISC_LABELS,
  DISC_STYLES,
  ENNEAGRAM_TYPES,
  OTHER_NAME_MAX,
  OTHER_RESULT_MAX,
  WORKING_GENIUS_GROUP_LABELS,
  WORKING_GENIUS_GROUPS,
  WORKING_GENIUS_PER_GROUP,
  WORKING_GENIUS_TYPES,
  type AssessmentKey,
} from "@/src/hiring/assessments";

/**
 * E04-REQ-25, 34, 35 (PRD D2): the five optional assessments' fields, one
 * component for the application form, the assessments step on `/my` and the
 * staff Record dialog (AD-E4-6). Uncontrolled: names are `a_<key>_<field>`
 * (`src/hiring/assessments.ts`), so a plain FormData carries them. Every
 * control is at least 44px tall (E04-REQ-14).
 */

const control = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const fileControl =
  "block min-h-11 w-full rounded-(--radius) border border-border-strong bg-surface px-2 py-2 text-base text-text file:mr-3 file:min-h-9 file:rounded-(--radius) file:border file:border-border-strong file:bg-surface-subtle file:px-3 file:text-sm file:font-semibold";
const labelClass = "mb-1 block text-sm font-semibold";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}

type Props = {
  /** Prefix for element ids, unique on the page. */
  idPrefix: string;
  /** Field messages keyed by field (or list) name. */
  errors: Record<string, string>;
  /** Starting values by field name (the staff Correct dialog). */
  defaults?: Record<string, string>;
  /** Offer a result file per assessment (not in the staff dialog). */
  withFiles?: boolean;
};

function Select({
  id,
  name,
  label,
  options,
  error,
  defaultValue,
  errorId,
}: {
  id: string;
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  error?: string;
  defaultValue?: string;
  errorId?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select id={id} name={name} defaultValue={defaultValue ?? ""} className={control} aria-invalid={error ? true : undefined} aria-describedby={error && errorId ? errorId : undefined}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const plain = (values: readonly (string | number)[]) => values.map((v) => ({ value: String(v), label: String(v) }));

/** The fields of one assessment, without a frame. */
export function OneAssessment({ assessment, idPrefix, errors, defaults = {}, withFiles = false }: Props & { assessment: AssessmentKey }) {
  const id = (field: string) => `${idPrefix}-${assessment}-${field}`;
  const name = (field: string) => assessmentField(assessment, field);
  const err = (field: string) => errors[name(field)];
  const errId = (field: string) => `${id(field)}-error`;
  const value = (field: string) => defaults[name(field)];

  let body: React.ReactNode = null;
  switch (assessment) {
    case "enneagram":
      body = (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Select id={id("type")} name={name("type")} label="Type" options={plain(ENNEAGRAM_TYPES)} error={err("type")} errorId={errId("type")} defaultValue={value("type")} />
            <FieldError id={errId("type")} message={err("type")} />
          </div>
          <div>
            <Select id={id("wing")} name={name("wing")} label="Wing" options={plain(ENNEAGRAM_TYPES)} error={err("wing")} errorId={errId("wing")} defaultValue={value("wing")} />
            <FieldError id={errId("wing")} message={err("wing")} />
          </div>
        </div>
      );
      break;
    case "disc": {
      const styles = DISC_STYLES.map((s) => ({ value: s, label: DISC_LABELS[s] }));
      body = (
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <div>
            <Select id={id("primary")} name={name("primary")} label="Primary style" options={styles} error={err("primary")} errorId={errId("primary")} defaultValue={value("primary")} />
            <FieldError id={errId("primary")} message={err("primary")} />
          </div>
          <div>
            <Select id={id("secondary")} name={name("secondary")} label="Secondary style" options={styles} error={err("secondary")} errorId={errId("secondary")} defaultValue={value("secondary")} />
            <FieldError id={errId("secondary")} message={err("secondary")} />
          </div>
        </div>
      );
      break;
    }
    case "working_genius":
      body = (
        <div className="flex flex-col gap-3">
          {WORKING_GENIUS_GROUPS.map((group) => (
            <fieldset key={group} className="m-0 min-w-0 border-0 p-0" aria-describedby={err(group) ? errId(group) : undefined}>
              <legend className={labelClass}>{WORKING_GENIUS_GROUP_LABELS[group]}</legend>
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: WORKING_GENIUS_PER_GROUP }, (_, i) => {
                  const slot = assessmentSlot(assessment, group, i + 1);
                  return (
                    <div key={slot}>
                      <label htmlFor={`${id(group)}-${i + 1}`} className="sr-only">
                        {`${WORKING_GENIUS_GROUP_LABELS[group]} ${i + 1}`}
                      </label>
                      <select id={`${id(group)}-${i + 1}`} name={slot} defaultValue={defaults[slot] ?? ""} className={control} aria-invalid={err(group) ? true : undefined}>
                        <option value="">—</option>
                        {WORKING_GENIUS_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
              <FieldError id={errId(group)} message={err(group)} />
            </fieldset>
          ))}
        </div>
      );
      break;
    case "clifton_strengths":
      body = (
        <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("themes") ? errId("themes") : undefined}>
          <legend className={labelClass}>Top {CLIFTON_TOP} themes, in order</legend>
          <div className="flex flex-col gap-2">
            {Array.from({ length: CLIFTON_TOP }, (_, i) => {
              const slot = assessmentSlot(assessment, "themes", i + 1);
              return (
                <div key={slot} className="grid grid-cols-[1.5rem_1fr] items-center gap-2">
                  <label htmlFor={`${id("themes")}-${i + 1}`} className="text-sm font-semibold tabular-nums text-text-muted">
                    <span className="sr-only">Theme </span>
                    {i + 1}
                  </label>
                  <select id={`${id("themes")}-${i + 1}`} name={slot} defaultValue={defaults[slot] ?? ""} className={control} aria-invalid={err("themes") ? true : undefined}>
                    <option value="">—</option>
                    {CLIFTON_THEMES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
          <FieldError id={errId("themes")} message={err("themes")} />
        </fieldset>
      );
      break;
    case "other":
      body = (
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor={id("name")} className={labelClass}>
              Assessment name
            </label>
            <input id={id("name")} name={name("name")} type="text" maxLength={OTHER_NAME_MAX} defaultValue={value("name")} className={control} aria-invalid={err("name") ? true : undefined} aria-describedby={err("name") ? errId("name") : undefined} />
            <FieldError id={errId("name")} message={err("name")} />
          </div>
          <div>
            <label htmlFor={id("result")} className={labelClass}>
              Result
            </label>
            <textarea id={id("result")} name={name("result")} rows={2} maxLength={OTHER_RESULT_MAX} defaultValue={value("result")} className={control} aria-invalid={err("result") ? true : undefined} aria-describedby={err("result") ? errId("result") : undefined} />
            <FieldError id={errId("result")} message={err("result")} />
          </div>
        </div>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-3" data-testid={`assessment-fields-${assessment}`}>
      {body}
      <div>
        <label htmlFor={id("notes")} className={labelClass}>
          Notes <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <textarea id={id("notes")} name={name("notes")} rows={2} maxLength={ASSESSMENT_NOTES_MAX} defaultValue={value("notes")} className={control} aria-invalid={err("notes") ? true : undefined} aria-describedby={err("notes") ? errId("notes") : undefined} />
        <FieldError id={errId("notes")} message={err("notes")} />
      </div>
      {withFiles ? (
        <div>
          <label htmlFor={id("file")} className={labelClass}>
            Result file <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <input
            id={id("file")}
            name={assessmentFileField(assessment)}
            type="file"
            accept={RESULT_FILE_ACCEPT}
            className={fileControl}
            aria-invalid={errors[assessmentFileField(assessment)] ? true : undefined}
            aria-describedby={[`${id("file")}-hint`, errors[assessmentFileField(assessment)] ? `${id("file")}-error` : null].filter(Boolean).join(" ")}
          />
          <p id={`${id("file")}-hint`} className="mt-1 text-sm text-text-muted">
            {RESULT_FILE_HINT}
          </p>
          <FieldError id={`${id("file")}-error`} message={errors[assessmentFileField(assessment)]} />
        </div>
      ) : null}
    </div>
  );
}

/** True when any message belongs to the assessment (so its section opens). */
const hasError = (errors: Record<string, string>, key: AssessmentKey) => Object.keys(errors).some((k) => k.startsWith(`a_${key}_`));

/** All five, each in its own collapsible section (closed until opened, or opened by a message). */
export function AssessmentFields(props: Props) {
  return (
    <div className="flex flex-col gap-2">
      {assessmentKeys.map((key) => (
        <details
          key={key}
          open={hasError(props.errors, key) || undefined}
          className="group rounded-(--radius) border border-border bg-surface px-3 open:pb-3"
          data-testid={`assessment-${key}`}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold">
            {assessmentLabel(key)}
            <ChevronDown size={16} className="shrink-0 text-text-muted group-open:rotate-180" />
          </summary>
          <div className="mt-2">
            <OneAssessment {...props} assessment={key} />
          </div>
        </details>
      ))}
    </div>
  );
}

/** The posted text fields of the assessments in a form (for drafts and the staff action). */
export function assessmentValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (typeof value === "string" && key.startsWith("a_") && value !== "") out[key] = value;
  }
  return out;
}

/** Drops empty file inputs from a FormData (a browser posts an empty file for each one left blank). */
export function dropEmptyFiles(data: FormData): void {
  for (const key of [...new Set(data.keys())]) {
    const value = data.get(key);
    if (value instanceof File && value.size === 0 && value.name === "") data.delete(key);
  }
}
