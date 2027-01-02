"use client";

import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BODY_TOO_LARGE, filesTooLarge, INTAKE_CONFIRMATION, INTAKE_FIELDS, PRIVACY_NOTICE } from "@/data/hiring/intake-form";
import { AssessmentFields } from "@/components/assessments/assessment-fields";
import { readStoredSource } from "../source-capture";
import { FILE_UNREADABLE, SEND_FAILED, unreadableFileFields } from "@/data/hiring/form-files";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { FIELD_IDS, questionFieldKeys } from "./application-field-ids";
import { ApplicationQuestionsSection } from "./application-questions-section";
import { section, sectionTitle } from "./application-section-styles";
import { checkApplication, type Fields } from "./check-application";
import { ContactDetailsSection } from "./contact-details-section";
import { ErrorSummary } from "./error-summary";
import { ResumeSection } from "./resume-section";
import { SubmitBar } from "./submit-bar";

type Answer = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Fields } };

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string) => void };
  }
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
  // Video rows taken off since the last check: their messages go without moving the person to the summary.
  const [removed, setRemoved] = useState<string[]>([]);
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
    ...questionFieldKeys(formQuestions, fields),
    ...Object.keys(fields),
  ].filter((key, i, all) => fields[key] && !removed.includes(key) && all.indexOf(key) === i);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || inert) return;
    const data = new FormData(event.currentTarget);
    if (startedAt.current) data.set(INTAKE_FIELDS.startedAt, String(startedAt.current));
    data.set(INTAKE_FIELDS.source, readStoredSource());
    const local = checkApplication(data, formQuestions);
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
        <ErrorSummary orderedErrors={orderedErrors} fields={fields} form={form} summary={summary} />
      ) : null}

      {/* Story 15.1: Contact details → Résumé and cover letter or CV → Application questions → Assessments → Submit. */}
      <ContactDetailsSection fields={fields} blurred={blurred} setBlur={setBlur} describedBy={describedBy} />

      <ResumeSection fields={fields} describedBy={describedBy} />

      {formQuestions.length > 0 ? (
        <ApplicationQuestionsSection formQuestions={formQuestions} fields={fields} describedBy={describedBy} onRemoveRow={(keys) => setRemoved((all) => [...all, ...keys])} />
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
      <SubmitBar inert={inert} pending={pending} />
    </form>
  );
}
