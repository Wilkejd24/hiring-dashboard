"use client";

import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  acceptsApplicationFileByName,
  acceptsResultFileByName,
  APPLICATION_FILE_ACCEPT,
  APPLICATION_FILE_HINT,
} from "@/src/core/document-types";
import { assessmentFileField, assessmentKeys } from "@/src/hiring/assessments";
import { AssessmentFields, dropEmptyFiles } from "../../assessment-fields";
import { readStoredSource } from "../source-capture";
import {
  BODY_TOO_LARGE,
  filesTooLarge,
  INTAKE_CONFIRMATION,
  INTAKE_FIELDS,
  intakeFormSchema,
  PRIVACY_NOTICE,
} from "@/src/hiring/intake-form";
import { FILE_UNREADABLE, SEND_FAILED, unreadableFileFields } from "@/src/hiring/form-files";
import { answerField } from "@/src/hiring/answers";
import { SHORT_ANSWER_MAX } from "@/src/hiring/setup-text";
import type { FormQuestion } from "@/src/hiring/setup-definition";
import { US_STATES } from "@/src/core/us-states";
import { EmailInput, PhoneInput } from "@/app/ui/contact-inputs";

type Fields = Record<string, string>;
type Answer = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Fields } };

const input = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const fileInput =
  "block min-h-11 w-full rounded-(--radius) border border-border-strong bg-surface px-2 py-2 text-base text-text file:mr-3 file:min-h-9 file:rounded-(--radius) file:border file:border-border-strong file:bg-surface-subtle file:px-3 file:text-sm file:font-semibold";
const label = "mb-1 block text-sm font-semibold";
const section = "rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4";
const sectionTitle = "mb-4 block text-xl font-semibold";

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string) => void };
  }
}

/** The text fields the browser checks before sending (the server checks them again). */
const CONTACT_FIELDS = ["firstName", "lastName", "email", "phone", "addressLine1", "addressLine2", "addressCity", "addressState", "addressPostalCode"] as const;

/** The id of each fixed field, for the error summary's links. */
const FIELD_IDS: Record<string, string> = {
  firstName: "apply-first-name",
  lastName: "apply-last-name",
  email: "apply-email",
  phone: "apply-phone",
  addressLine1: "apply-address1",
  addressLine2: "apply-address2",
  addressCity: "apply-city",
  addressState: "apply-state",
  addressPostalCode: "apply-zip",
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
 * request to `/jobs/<id>/apply/send`; files are pre-checked by name and size so a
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
  // Email and phone are also checked when the person leaves the field (never on every keystroke).
  const [blurred, setBlurred] = useState<Fields>({});
  const setBlur = (key: string) => (message: string | null) =>
    setBlurred((cur) => {
      const rest = { ...cur };
      delete rest[key];
      return message ? { ...rest, [key]: message } : rest;
    });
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
    // Story 15.1: the contact details, checked here with the server's own rules so every message shows at once.
    const contact = intakeFormSchema.safeParse(Object.fromEntries(CONTACT_FIELDS.map((key) => [key, data.get(INTAKE_FIELDS[key]) ?? ""])));
    if (!contact.success) for (const issue of contact.error.issues) local[String(issue.path[0])] ??= issue.message;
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
      const response = await fetch(`/jobs/${roleId}/apply/send`, { method: "POST", body: data });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (!answer && response.status !== 200) {
        // Not our JSON (an old cached page posting to a moved address, or a proxy's error page): reloading fixes the first.
        setFormError("We couldn't send your application. Reload the page and try again; what you typed may need to be filled in again.");
        window.turnstile?.reset();
        return;
      }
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

  const describedBy = (key: string, hint?: string) => [hint, fields[key] || blurred[key] ? `${key}-error` : null].filter(Boolean).join(" ") || undefined;

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      // Story 15.1: below 760px the sticky Submit bar must never hide the field a jump or Tab lands on (WCAG 2.4.11).
      className="flex flex-col gap-5 max-[759px]:[&_input]:scroll-mb-28 max-[759px]:[&_select]:scroll-mb-28 max-[759px]:[&_textarea]:scroll-mb-28 max-[759px]:[&_summary]:scroll-mb-28"
      data-testid="apply-form"
    >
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
          <h2 className="text-base font-bold">
            {orderedErrors.length === 1 ? "There is 1 problem with your application" : `There are ${orderedErrors.length} problems with your application`}
          </h2>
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

      {/* Story 15.1: Contact details → Résumé and cover letter or CV → Application questions → Assessments → Submit. */}
      <section className={section} data-testid="apply-contact">
        <h2 id="contact-title" className={sectionTitle}>
          Contact details
        </h2>
        <div className="flex flex-col gap-4">
          {/* Hiring manager, 2026-12-16: first and last name collected separately. */}
          <div className="grid gap-4 min-[560px]:grid-cols-2">
            <div>
              <label htmlFor="apply-first-name" className={label}>
                First name
                <Required />
              </label>
              <input id="apply-first-name" name={INTAKE_FIELDS.firstName} type="text" autoComplete="given-name" required maxLength={60} className={input} aria-invalid={fields.firstName ? true : undefined} aria-describedby={describedBy("firstName")} />
              <FieldError id="firstName-error" message={fields.firstName} />
            </div>
            <div>
              <label htmlFor="apply-last-name" className={label}>
                Last name
                <Required />
              </label>
              <input id="apply-last-name" name={INTAKE_FIELDS.lastName} type="text" autoComplete="family-name" required maxLength={60} className={input} aria-invalid={fields.lastName ? true : undefined} aria-describedby={describedBy("lastName")} />
              <FieldError id="lastName-error" message={fields.lastName} />
            </div>
          </div>
          <div className="grid gap-4 min-[560px]:grid-cols-2">
            <div>
              <label htmlFor="apply-email" className={label}>
                Email address
                <Required />
              </label>
              <EmailInput id="apply-email" name={INTAKE_FIELDS.email} required maxLength={254} onCheck={setBlur("email")} className={input} aria-invalid={fields.email || blurred.email ? true : undefined} aria-describedby={describedBy("email")} />
              <FieldError id="email-error" message={fields.email ?? blurred.email} />
            </div>
            <div>
              <label htmlFor="apply-phone" className={label}>
                Phone
                <Required />
              </label>
              <PhoneInput id="apply-phone" name={INTAKE_FIELDS.phone} required onCheck={setBlur("phone")} className={input} aria-invalid={fields.phone || blurred.phone ? true : undefined} aria-describedby={describedBy("phone", "phone-hint")} />
              <p id="phone-hint" className="mt-1 text-sm text-text-muted">
                With area code.
              </p>
              <FieldError id="phone-error" message={fields.phone ?? blurred.phone} />
            </div>
          </div>
          <fieldset className="m-0 min-w-0 border-0 p-0" data-testid="apply-address">
            <legend className="mb-2 text-base font-semibold">
              Mailing address
              <Required />
            </legend>
            <div className="flex flex-col gap-4">
              <div>
                <label htmlFor="apply-address1" className={label}>
                  Street address
                  <Required />
                </label>
                <input id="apply-address1" name={INTAKE_FIELDS.addressLine1} type="text" autoComplete="address-line1" required maxLength={120} className={input} aria-invalid={fields.addressLine1 ? true : undefined} aria-describedby={describedBy("addressLine1")} />
                <FieldError id="addressLine1-error" message={fields.addressLine1} />
              </div>
              <div>
                <label htmlFor="apply-address2" className={label}>
                  Apartment, suite or unit <span className="font-normal text-text-muted">(optional)</span>
                </label>
                <input id="apply-address2" name={INTAKE_FIELDS.addressLine2} type="text" autoComplete="address-line2" maxLength={120} className={input} aria-invalid={fields.addressLine2 ? true : undefined} aria-describedby={describedBy("addressLine2")} />
                <FieldError id="addressLine2-error" message={fields.addressLine2} />
              </div>
              <div className="grid gap-4 min-[560px]:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
                <div>
                  <label htmlFor="apply-city" className={label}>
                    City
                    <Required />
                  </label>
                  <input id="apply-city" name={INTAKE_FIELDS.addressCity} type="text" autoComplete="address-level2" required maxLength={80} className={input} aria-invalid={fields.addressCity ? true : undefined} aria-describedby={describedBy("addressCity")} />
                  <FieldError id="addressCity-error" message={fields.addressCity} />
                </div>
                <div>
                  <label htmlFor="apply-state" className={label}>
                    State
                    <Required />
                  </label>
                  <select id="apply-state" name={INTAKE_FIELDS.addressState} autoComplete="address-level1" required defaultValue="" className={`${input} ui-select`} aria-invalid={fields.addressState ? true : undefined} aria-describedby={describedBy("addressState")}>
                    <option value="">Choose…</option>
                    {US_STATES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <FieldError id="addressState-error" message={fields.addressState} />
                </div>
                <div>
                  <label htmlFor="apply-zip" className={label}>
                    ZIP code
                    <Required />
                  </label>
                  <input id="apply-zip" name={INTAKE_FIELDS.addressPostalCode} type="text" autoComplete="postal-code" inputMode="numeric" required maxLength={10} className={input} aria-invalid={fields.addressPostalCode ? true : undefined} aria-describedby={describedBy("addressPostalCode")} />
                  <FieldError id="addressPostalCode-error" message={fields.addressPostalCode} />
                </div>
              </div>
            </div>
          </fieldset>
        </div>
      </section>

      <section className={section} data-testid="apply-files">
        <h2 id="files-title" className={sectionTitle}>
          Resume and cover letter or CV
        </h2>
        <div className="flex flex-col gap-4">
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
              Cover letter or CV <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <input id="apply-cover" name={INTAKE_FIELDS.coverLetter} type="file" accept={APPLICATION_FILE_ACCEPT} className={fileInput} aria-invalid={fields.coverLetter ? true : undefined} aria-describedby={describedBy("coverLetter", "cover-hint")} />
            <p id="cover-hint" className="mt-1 text-sm text-text-muted">
              {APPLICATION_FILE_HINT}
            </p>
            <FieldError id="coverLetter-error" message={fields.coverLetter} />
          </div>
        </div>
      </section>

      {formQuestions.length > 0 ? (
        <section className={section} data-testid="apply-questions">
          <h2 id="questions-title" className={sectionTitle}>
            Application questions
          </h2>
          <div className="flex flex-col gap-4">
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
          </div>
        </section>
      ) : null}

      {/* E04-REQ-25 (D2): the five assessments, the same for every role, all optional. */}
      <section className={section}>
        <fieldset className="m-0 min-w-0 border-0 p-0" data-testid="apply-assessments" aria-describedby="assessments-help">
          <legend id="assessments-title" className={sectionTitle}>
            Assessments you&apos;ve taken <span className="text-base font-normal text-text-muted">(optional)</span>
          </legend>
          <p id="assessments-help" className="mb-3 text-sm text-text-muted">
            Taken any of these? Add your results to help us get to know you. Skip any you haven&apos;t taken.
          </p>
          <AssessmentFields idPrefix="apply" errors={fields} withFiles withNotes={false} />
        </fieldset>
      </section>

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
      {/* Story 15.1: on a phone, Submit stays in reach at the bottom of the screen. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-[759px]:sticky max-[759px]:bottom-0 max-[759px]:z-10 max-[759px]:-mx-4 max-[759px]:border-t max-[759px]:border-border max-[759px]:bg-surface max-[759px]:px-4 max-[759px]:py-3 max-[759px]:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-[759px]:shadow-pop" data-testid="apply-submit-bar">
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
