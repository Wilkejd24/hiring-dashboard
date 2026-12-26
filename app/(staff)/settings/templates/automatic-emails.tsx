"use client";

import { useRef, useState, useTransition } from "react";
import { Chip } from "@/components/display/chip";
import {
  AUTO_EMAILS,
  defaultTemplate,
  sampleValues,
  type AutoEmailKey,
} from "@/data/comms/automatic-emails/wording";
import { AUTO_FIELD_INFO } from "@/data/comms/automatic-emails/fields";
import { checkAutoEmail } from "@/data/comms/automatic-emails/checks";
import { renderAutoEmail } from "@/data/comms/automatic-emails/render";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { resetAutomaticEmailAction, saveAutomaticEmailAction } from "./automatic-actions";

/** One automatic email on the Message templates page: its row, and the editor (subject, message, fields, live preview, Reset to default). */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

export type AutomaticRow = { key: AutoEmailKey; subject: string; body: string; custom: boolean };

export function AutomaticEmailRow({ row }: { row: AutomaticRow }) {
  const def = AUTO_EMAILS[row.key];
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="automatic-email-row" data-key={row.key}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <b className="break-words text-base">{def.label}</b>
          {row.custom ? <Chip>Edited</Chip> : <Chip>Default</Chip>}
        </div>
        <p className="text-sm text-text-muted">{def.when}</p>
        <p className="break-words text-sm">
          <span className="text-[13px] font-semibold text-text-muted">Subject</span> {row.subject}
        </p>
      </div>
      <button ref={button} type="button" className={secondaryButton} aria-label={`Edit ${def.label}`} onClick={() => setOpen(true)}>
        Edit
      </button>
      {open ? (
        <AutomaticDialog
          row={row}
          onClose={() => {
            setOpen(false);
            requestAnimationFrame(() => button.current?.focus());
          }}
        />
      ) : null}
    </li>
  );
}

function AutomaticDialog({ row, onClose }: { row: AutomaticRow; onClose: () => void }) {
  const def = AUTO_EMAILS[row.key];
  const [values, setValues] = useState({ subject: row.subject, body: row.body });
  const [fields, setFields] = useState<{ subject?: string; body?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[] | null>(null);
  const [busy, start] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const lastFocus = useRef<"subject" | "body">("body");
  /** As last saved: a save with a warning leaves the editor open. */
  const [kept, setKept] = useState(values);
  const mayClose = useUnsavedGuard(useChanged(values, kept) && !busy, "Discard your changes to this email?");
  const checks = checkAutoEmail(row.key, values);
  const preview = renderAutoEmail(row.key, values, sampleValues(row.key));

  function close() {
    if (busy) return;
    onClose();
  }

  /** Puts `{field}` where the cursor was in the subject or message. */
  function insert(name: string) {
    const token = `{${name}}`;
    const target = lastFocus.current === "subject" ? subjectRef.current : bodyRef.current;
    const field = lastFocus.current;
    if (!target) return;
    const at = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? at;
    const next = target.value.slice(0, at) + token + target.value.slice(end);
    setValues((v) => ({ ...v, [field]: next }));
    requestAnimationFrame(() => {
      target.focus();
      target.setSelectionRange(at + token.length, at + token.length);
    });
  }

  function save() {
    setError(null);
    setSaved(null);
    if (checks.errors.subject || checks.errors.body) {
      setFields(checks.errors);
      return;
    }
    setFields({});
    start(async () => {
      let result;
      try {
        result = await saveAutomaticEmailAction(row.key, values);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        setKept(values);
        announceSaved("Email saved");
        // A warning stays on screen, so the editor stays open to show it.
        if (result.data.warnings.length > 0) return setSaved(result.data.warnings);
        onClose();
        return;
      }
      const f = (result.error.fields ?? {}) as { subject?: string; body?: string };
      setFields(f);
      setError(Object.keys(f).length > 0 ? null : result.error.message);
    });
  }

  function reset() {
    if (!window.confirm("Reset this email to the default text? Your wording is removed.")) return;
    setError(null);
    start(async () => {
      let result;
      try {
        result = await resetAutomaticEmailAction(row.key);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (!result.ok) return setError(result.error.message);
      announceSaved("Email reset to the default");
      onClose();
    });
  }

  const describe = (key: "subject" | "body") => (fields[key] ? { "aria-invalid": true as const, "aria-describedby": `auto-${key}-error` } : {});
  const isDefault = values.subject === defaultTemplate(row.key).subject && values.body === defaultTemplate(row.key).body;

  return (
    <Dialog open onClose={close} title={`Edit: ${def.label}`} testId="automatic-email-dialog" wide>
      <form
        className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) save();
        }}
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-text-muted">{def.when}</p>
          <div>
            <label htmlFor="auto-subject" className="eyebrow block">
              Subject
            </label>
            <input
              id="auto-subject"
              ref={subjectRef}
              className={inputClass}
              value={values.subject}
              disabled={busy}
              onFocus={() => (lastFocus.current = "subject")}
              onChange={(e) => setValues((v) => ({ ...v, subject: e.target.value }))}
              {...describe("subject")}
            />
            <FieldError id="auto-subject-error" message={fields.subject} />
          </div>
          <div>
            <label htmlFor="auto-body" className="eyebrow block">
              Message
            </label>
            <textarea
              id="auto-body"
              ref={bodyRef}
              rows={14}
              className={inputClass}
              value={values.body}
              disabled={busy}
              onFocus={() => (lastFocus.current = "body")}
              onChange={(e) => setValues((v) => ({ ...v, body: e.target.value }))}
              {...describe("body")}
            />
            <FieldError id="auto-body-error" message={fields.body} />
          </div>
          {checks.warnings.length > 0 ? (
            <div role="status" className="rounded-(--radius) border border-border bg-warning-bg px-3 py-2 text-sm text-warning-text" data-testid="automatic-email-warning">
              {checks.warnings.map((w) => (
                <p key={w} className="m-0">
                  {w}
                </p>
              ))}
            </div>
          ) : null}
          <section aria-labelledby="auto-preview-title" className="rounded-(--radius) border border-border bg-surface-subtle p-3" data-testid="automatic-email-preview">
            <h4 id="auto-preview-title" className="m-0 text-sm">
              Preview with sample values
            </h4>
            <p className="m-0 mt-2 break-words text-sm">
              <b>Subject:</b> <span data-testid="automatic-email-preview-subject">{preview.subject}</span>
            </p>
            <pre className="m-0 mt-2 whitespace-pre-wrap break-words font-sans text-sm" data-testid="automatic-email-preview-body">
              {preview.body}
            </pre>
          </section>
        </div>
        <aside className="flex flex-col gap-2 rounded-(--radius) bg-surface-subtle p-3 text-sm" aria-labelledby="auto-fields-title" data-testid="automatic-email-fields">
          <h4 id="auto-fields-title" className="m-0">
            Fields
          </h4>
          <p className="m-0">Click one to put it where your cursor is. Anything else in braces is refused. A field with nothing to show is left blank.</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {def.fields.map((f) => (
              <li key={f}>
                <button type="button" className="font-mono font-semibold underline" disabled={busy} onClick={() => insert(f)} aria-label={`Insert {${f}}`}>
                  {`{${f}}`}
                </button>
                <div>{AUTO_FIELD_INFO[f].meaning}</div>
              </li>
            ))}
          </ul>
        </aside>
        {saved ? (
          <div className="md:col-span-2" role="status" data-testid="automatic-email-saved-warning">
            <p className="m-0 text-sm">
              <b>Saved.</b> {saved.join(" ")}
            </p>
          </div>
        ) : null}
        {error ? (
          <div className="md:col-span-2">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2 md:col-span-2">
          <button type="button" className={textButton} disabled={busy || (!row.custom && isDefault)} onClick={reset}>
            Reset to default
          </button>
          <div className="flex gap-2">
            <button type="button" className={textButton} disabled={busy} onClick={() => mayClose() && close()}>
              {saved ? "Close" : "Cancel"}
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              {busy ? "Saving…" : "Save email"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
