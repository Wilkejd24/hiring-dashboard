"use client";

import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { acceptsApplicationFileByName, acceptsResultFileByName, APPLICATION_FILE_ACCEPT, APPLICATION_FILE_HINT } from "@/src/core/document-types";
import { assessmentFileField, assessmentKeys } from "@/src/hiring/assessments";
import { AssessmentFields, dropEmptyFiles } from "../../assessment-fields";
import { readStoredSource } from "../source-capture";
import { BODY_TOO_LARGE, filesTooLarge, INTAKE_CONFIRMATION, INTAKE_FIELDS, PRIVACY_NOTICE } from "@/src/hiring/intake-form";
import { FILE_UNREADABLE, SEND_FAILED, unreadableFileFields } from "@/src/hiring/form-files";
import { answerField } from "@/src/hiring/answers";
import { SHORT_ANSWER_MAX, type FormQuestion } from "@/src/hiring/setup-definition";

type Fields = Record<string, string>;
type Answer = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Fields } };

const input = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const fileInput =
  "block min-h-11 w-full rounded-(--radius) border border-border-strong bg-surface px-2 py-2 text-base text-text file:mr-3 file:min-h-9 file:rounded-(--radius) file:border file:border-border-strong file:bg-surface-subtle file:px-3 file:text-sm file:font-semibold";
const label = "mb-1 block text-sm font-semibold";

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string) => void };
  }
}

/** The id of each fixed field, for the error summary's links. */
const FIELD_IDS: Record<string, string> = {
  name: "apply-name",
  email: "apply-email",
  phone: "apply-phone",
  resume: "apply-resume",
  coverLetter: "apply-cover",
};

/** A "*" for a required field; hidden from screen readers, which hear `required`. */
function Required() {
  return (
    <span aria-hidden="true" className="text-danger-text">
      {" "}
      *
    </span>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}

/**
 * E04-REQ-05..07, 11, 12, 14: the application form. Posts one multipart
 * request to `/jobs/<id>/apply`; files are pre-checked by name and size so a
 * large file is refused before it uploads. The honeypot field is hidden from
 * people and screen readers. Every accepted submission shows the same thanks.
 */
export function ApplyForm({
  roleId,
  roleTitle,
  formQuestions = [],
  siteKey,
  turnstileAction,
  inert = false,
}: {
  roleId: string;
  roleTitle: string;
  /** E04-REQ-24: the role's own short questions, posted as `q_<id>`. */
  formQuestions?: FormQuestion[];
  siteKey: string | null;
  /** The widget's `data-action` (TURNSTILE_ACTION); the server checks siteverify echoes it. */
  turnstileAction: string;
  /** E12-REQ-06: the staff preview. Nothing is sent and Submit is switched off. */
  inert?: boolean;
}) {
  const startedAt = useRef(0);
  const [fields, setFields] = useState<Fields>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const thanks = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);
  useEffect(() => {
    if (done) thanks.current?.focus();
  }, [done]);
  // E11-REQ-10: when the answer has field errors, the summary above the form takes focus.
  useEffect(() => {
    if (Object.keys(fields).length > 0) summary.current?.focus();
  }, [fields]);

  /** Field keys in the order they appear: the fixed fields, the role's questions, then anything else (assessments). */
  const orderedErrors = [
    ...Object.keys(FIELD_IDS),
    ...formQuestions.map((q) => answerField(q.id)),
    ...Object.keys(fields),
  ].filter((key, i, all) => fields[key] && all.indexOf(key) === i);

  function goToField(event: React.MouseEvent<HTMLAnchorElement>, key: string) {
    const escaped = CSS.escape(key);
    const control =
      form.current?.querySelector<HTMLElement>(`[name="${escaped}"], [aria-describedby~="${escaped}-error"]`) ??
      (FIELD_IDS[key] ? document.getElementById(FIELD_IDS[key]) : null);
    event.preventDefault();
    // A key with no control of its own (for example a form-wide check): the summary keeps focus.
    (control ?? summary.current)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || inert) return;
    const data = new FormData(event.currentTarget);
    if (startedAt.current) data.set(INTAKE_FIELDS.startedAt, String(startedAt.current));
    data.set(INTAKE_FIELDS.source, readStoredSource());
    const local: Fields = {};
    for (const key of [INTAKE_FIELDS.resume, INTAKE_FIELDS.coverLetter]) {
      const file = data.get(key);
      if (!(file instanceof File) || file.size === 0) {
        if (key === INTAKE_FIELDS.resume) local.resume = "Choose your resume.";
        data.delete(key);
        continue;
      }
      const check = acceptsApplicationFileByName(file.name, file.size);
      if (!check.ok) local[key] = check.message;
    }
    // Story 4.4: result files, pre-checked by name and size; empty file inputs are not sent.
    dropEmptyFiles(data);
    for (const key of assessmentKeys) {
      const file = data.get(assessmentFileField(key));
      if (!(file instanceof File)) continue;
      const check = acceptsResultFileByName(file.name, file.size);
      if (!check.ok) local[assessmentFileField(key)] = check.message;
    }
    if (Object.keys(local).length > 0) {
      setFields(local);
      setFormError("Check the highlighted fields.");
      return;
    }
    if (filesTooLarge(data)) {
      setFields({});
      setFormError(BODY_TOO_LARGE);
      return;
    }
    setPending(true);
    setFormError(null);
    // Safari fails the whole send when a chosen file can't be read (an iCloud placeholder): find it first.
    const unreadable = await unreadableFileFields(data);
    if (unreadable.length > 0) {
      setPending(false);
      setFields(Object.fromEntries(unreadable.map((key) => [key, FILE_UNREADABLE])));
      setFormError("Check the highlighted fields.");
      return;
    }
    try {
      const response = await fetch(`/jobs/${roleId}/apply`, { method: "POST", body: data });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (answer?.ok) {
        setDone(true);
        return;
      }
      setFields(answer?.error.fields ?? {});
      setFormError(answer?.error.message ?? "We couldn't send your application. Try again in a few minutes.");
      // A Turnstile token works once: every answer that is not ok needs a fresh one.
      window.turnstile?.reset();
    } catch {
      window.turnstile?.reset();
      setFormError(SEND_FAILED);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="mt-3 rounded-(--radius) border border-l-4 border-success-text bg-surface p-4" data-testid="apply-thanks">
        <p className="text-lg font-bold">{INTAKE_CONFIRMATION}</p>
        <p className="mt-1">We have your application for {roleTitle}.</p>
      </div>
    );
  }

  const describedBy = (key: string, hint?: string) => [hint, fields[key] ? `${key}-error` : null].filter(Boolean).join(" ") || undefined;

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="mt-3 flex flex-col gap-4" data-testid="apply-form">
      {/* E04-REQ-12: people never see or fill this; bots that fill every field are refused. */}
      <input type="hidden" name={INTAKE_FIELDS.source} defaultValue="" />
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden">
        <label htmlFor="apply-website">Website</label>
        <input id="apply-website" type="text" name={INTAKE_FIELDS.honeypot} tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      {orderedErrors.length > 0 ? (
        <div
          ref={summary}
          role="alert"
          tabIndex={-1}
          className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg p-4"
          data-testid="error-summary"
        >
          <h3 className="text-base font-bold">
            {orderedErrors.length === 1 ? "There is 1 problem with your application" : `There are ${orderedErrors.length} problems with your application`}
          </h3>
          <ul className="mt-2 list-disc pl-5">
            {orderedErrors.map((key) => (
              <li key={key}>
                <a
                  href={`#${FIELD_IDS[key] ?? `${key}-error`}`}
                  onClick={(event) => goToField(event, key)}
                  className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4"
                >
                  {fields[key]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <label htmlFor="apply-name" className={label}>
          Full name
          <Required />
        </label>
        <input id="apply-name" name={INTAKE_FIELDS.name} type="text" autoComplete="name" required maxLength={120} className={input} aria-invalid={fields.name ? true : undefined} aria-describedby={describedBy("name")} />
        <FieldError id="name-error" message={fields.name} />
      </div>
      <div>
        <label htmlFor="apply-email" className={label}>
          Email address
          <Required />
        </label>
        <input id="apply-email" name={INTAKE_FIELDS.email} type="email" autoComplete="email" inputMode="email" required maxLength={254} className={input} aria-invalid={fields.email ? true : undefined} aria-describedby={describedBy("email")} />
        <FieldError id="email-error" message={fields.email} />
      </div>
      <div>
        <label htmlFor="apply-phone" className={label}>
          Phone <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <input id="apply-phone" name={INTAKE_FIELDS.phone} type="tel" autoComplete="tel" maxLength={40} className={input} aria-invalid={fields.phone ? true : undefined} aria-describedby={describedBy("phone")} />
        <FieldError id="phone-error" message={fields.phone} />
      </div>
      <div>
        <label htmlFor="apply-resume" className={label}>
          Resume
          <Required />
        </label>
        <input id="apply-resume" name={INTAKE_FIELDS.resume} type="file" accept={APPLICATION_FILE_ACCEPT} required className={fileInput} aria-invalid={fields.resume ? true : undefined} aria-describedby={describedBy("resume", "resume-hint")} />
        <p id="resume-hint" className="mt-1 text-sm text-text-muted">
          {APPLICATION_FILE_HINT}
        </p>
        <FieldError id="resume-error" message={fields.resume} />
      </div>
      <div>
        <label htmlFor="apply-cover" className={label}>
          Cover letter <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <input id="apply-cover" name={INTAKE_FIELDS.coverLetter} type="file" accept={APPLICATION_FILE_ACCEPT} className={fileInput} aria-invalid={fields.coverLetter ? true : undefined} aria-describedby={describedBy("coverLetter", "cover-hint")} />
        <p id="cover-hint" className="mt-1 text-sm text-text-muted">
          {APPLICATION_FILE_HINT}
        </p>
        <FieldError id="coverLetter-error" message={fields.coverLetter} />
      </div>

      {formQuestions.map((q) => {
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

      {/* E04-REQ-25 (D2): the five assessments, the same for every role, all optional. */}
      <fieldset className="m-0 min-w-0 border-0 p-0" data-testid="apply-assessments" aria-describedby="assessments-help">
        <legend className="text-lg font-semibold">
          Assessments you&apos;ve taken <span className="text-base font-normal text-text-muted">(optional)</span>
        </legend>
        <p id="assessments-help" className="mb-2 mt-1 text-sm text-text-muted">
          Taken any of these? Add your results to help us get to know you. Skip any you haven&apos;t taken.
        </p>
        <AssessmentFields idPrefix="apply" errors={fields} withFiles withNotes={false} />
      </fieldset>

      {siteKey && !inert ? (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
          <div className="cf-turnstile" data-sitekey={siteKey} data-action={turnstileAction} data-size="flexible" />
        </>
      ) : null}

      <p className="rounded-(--radius) bg-surface-subtle p-3 text-sm" data-testid="privacy-notice">
        <b>Your privacy.</b> {PRIVACY_NOTICE}
      </p>
      {formError ? (
        <div role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid="apply-error">
          {formError}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="submit"
          disabled={inert ? undefined : pending}
          aria-disabled={inert ? true : undefined}
          aria-describedby={inert ? "preview-off" : undefined}
          className={`min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white sm:w-auto ${
            inert ? "cursor-not-allowed opacity-50" : "enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          }`}
        >
          {pending ? "Sending…" : "Submit application"}
        </button>
        {inert ? (
          <span id="preview-off" className="text-[13px] text-text-muted">
            Turned off in preview
          </span>
        ) : null}
      </div>
    </form>
  );
}
