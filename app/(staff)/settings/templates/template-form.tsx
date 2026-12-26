"use client";

import { useRef, useState, useTransition } from "react";
import { FILL_INS, FILL_IN_MEANINGS } from "@/data/comms/fill-ins";
import { BODY_MAX_LENGTH, messageKindLabel, SUBJECT_MAX_LENGTH, type TemplateKind } from "@/data/comms/model";
import { TEMPLATE_NAME_MAX_LENGTH, templateFieldErrors } from "@/data/comms/template-schema";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import {
  createTemplateAction,
  restoreTemplateAction,
  retireTemplateAction,
  updateTemplateAction,
  type TemplateActionResult,
  type TemplateFields,
} from "./actions";
import { LIST_HEADING_IDS, retireButtonId } from "./ids";

/** The Templates page's controls (story 5.2, E05-UJ-2): New template, Edit, Retire and Restore. */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const EMPTY: TemplateFields = { name: "", kind: "update", subject: "", body: "" };

/** `updatedAt` (ISO) goes back with every change, so a template changed since the page loaded is refused. */
export type EditableTemplate = { id: string; name: string; kind: TemplateKind; subject: string; body: string; updatedAt: string };


/**
 * After Retire or Restore moves the row, focus its counterpart button once the
 * page has re-rendered, or the heading of the list it moved to.
 */
function focusWhenShown(id: string, fallbackId: string) {
  let frames = 0;
  const step = () => {
    const target = document.getElementById(id);
    if (target) return target.focus();
    if (++frames < 30) return void requestAnimationFrame(step);
    document.getElementById(fallbackId)?.focus();
  };
  requestAnimationFrame(step);
}

/**
 * Open state for one dialog. The dialog is mounted only while open (a page of
 * closed dialogs would repeat every field); closing hands focus back to the
 * button that opened it.
 */
function useOpener() {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  };
  return { button, open, show: () => setOpen(true), close };
}

export function NewTemplateButton() {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={primaryButton} onClick={show}>
        + New template
      </button>
      {open ? <TemplateDialog open onClose={close} /> : null}
    </>
  );
}

export function EditTemplateButton({ template }: { template: EditableTemplate }) {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={show} aria-label={`Edit ${template.name}`}>
        Edit
      </button>
      {open ? <TemplateDialog open onClose={close} template={template} /> : null}
    </>
  );
}

/** E05-REQ-19: Retire (no longer offered when sending) or Restore. Never delete. */
export function RetireButton({ template, retired }: { template: { id: string; name: string; updatedAt: string }; retired: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = retired ? "Restore" : "Retire";

  function act() {
    setError(null);
    startTransition(async () => {
      let result: TemplateActionResult;
      try {
        result = retired ? await restoreTemplateAction(template.id, template.updatedAt) : await retireTemplateAction(template.id, template.updatedAt);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (!result.ok) return setError(result.error.message);
      announceSaved(retired ? "Template restored" : "Template retired");
      focusWhenShown(retireButtonId(template.id, !retired), retired ? LIST_HEADING_IDS.active : LIST_HEADING_IDS.retired);
    });
  }

  return (
    <>
      <button
        id={retireButtonId(template.id, retired)}
        type="button"
        className={secondaryButton}
        disabled={pending}
        onClick={act}
        aria-label={`${label} ${template.name}`}
      >
        {pending ? (retired ? "Restoring…" : "Retiring…") : label}
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

type Fields = Partial<Record<keyof TemplateFields, string>>;

/** E05-REQ-18, 21..23: the template editor, with the four fill-ins and what each becomes beside it. */
function TemplateDialog({ open, onClose, template }: { open: boolean; onClose: () => void; template?: EditableTemplate }) {
  const start: TemplateFields = template ? { name: template.name, kind: template.kind, subject: template.subject, body: template.body } : EMPTY;
  const [values, setValues] = useState<TemplateFields>(start);
  const [fields, setFields] = useState<Fields>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const mayClose = useUnsavedGuard(useChanged(values) && !saving, "Discard your changes to this template?");

  const set = (key: keyof TemplateFields) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  function close() {
    if (saving) return;
    onClose();
  }

  function save() {
    setError(null);
    // The same schema the server uses: field errors show before anything is sent.
    const local = templateFieldErrors(values);
    if (local) {
      setFields(local);
      return;
    }
    setFields({});
    startSaving(async () => {
      let result: TemplateActionResult;
      try {
        result = template ? await updateTemplateAction(template.id, values, template.updatedAt) : await createTemplateAction(values);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(template ? "Template saved" : "Template added");
        return;
      }
      const f: Fields = result.error.fields ?? {};
      setFields(f);
      // One place per error: a field's own message, or the box when no field has one.
      setError(Object.keys(f).length > 0 ? null : result.error.message);
    });
  }

  const describe = (key: keyof TemplateFields) =>
    fields[key] ? { "aria-invalid": true as const, "aria-describedby": `template-${key}-error` } : {};

  return (
    <Dialog open={open} onClose={close} title={template ? "Edit template" : "New template"} testId="template-dialog" wide>
      <form
        className="grid gap-5 md:grid-cols-[minmax(0,1fr)_230px]"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) save();
        }}
      >
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="template-name" className="eyebrow block">
              Name
            </label>
            <input
              id="template-name"
              className={inputClass}
              value={values.name}
              maxLength={TEMPLATE_NAME_MAX_LENGTH}
              disabled={saving}
              onChange={(e) => set("name")(e.target.value)}
              {...describe("name")}
            />
            <FieldError id="template-name-error" message={fields.name} />
          </div>
          <fieldset aria-describedby={fields.kind ? "template-kind-error" : undefined}>
            <legend className="eyebrow">Kind</legend>
            {values.kind === "welcome" ? (
              <p className="mt-1 text-base" data-testid="template-kind-welcome">
                Welcome email. Sent by Send welcome on a hired person&apos;s Onboarding section. Use {"{welcome link}"} and {"{start date}"}.
              </p>
            ) : null}
            {values.kind === "welcome_reminder" ? (
              <p className="mt-1 text-base" data-testid="template-kind-welcome-reminder">
                Welcome reminder. Emailed to a new hire 7 and 2 days before their start while tasks are open. Use {"{welcome link}"} and {"{start date}"}.
              </p>
            ) : null}
            <div className={`mt-1 flex gap-4 text-base${values.kind === "welcome" || values.kind === "welcome_reminder" ? " hidden" : ""}`}>
              {(["update", "decision"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="template-kind"
                    value={k}
                    checked={values.kind === k}
                    disabled={saving}
                    onChange={() => set("kind")(k)}
                    {...describe("kind")}
                  />
                  {messageKindLabel(k)}
                </label>
              ))}
            </div>
            <FieldError id="template-kind-error" message={fields.kind} />
          </fieldset>
          <div>
            <label htmlFor="template-subject" className="eyebrow block">
              Subject
            </label>
            <input
              id="template-subject"
              className={inputClass}
              value={values.subject}
              maxLength={SUBJECT_MAX_LENGTH}
              disabled={saving}
              onChange={(e) => set("subject")(e.target.value)}
              {...describe("subject")}
            />
            <FieldError id="template-subject-error" message={fields.subject} />
          </div>
          <div>
            <label htmlFor="template-body" className="eyebrow block">
              Message
            </label>
            <textarea
              id="template-body"
              rows={12}
              maxLength={BODY_MAX_LENGTH}
              className={inputClass}
              value={values.body}
              disabled={saving}
              onChange={(e) => set("body")(e.target.value)}
              {...describe("body")}
            />
            <FieldError id="template-body-error" message={fields.body} />
          </div>
        </div>
        <aside className="flex flex-col gap-2 rounded-(--radius) bg-surface-subtle p-3 text-sm" aria-labelledby="fill-ins-title" data-testid="fill-ins">
          <h4 id="fill-ins-title" className="m-0">
            Fill-ins
          </h4>
          <p className="m-0">Type these exactly. When a message is drafted, each becomes:</p>
          <dl className="m-0 flex flex-col gap-2">
            {FILL_INS.map((f) => (
              <div key={f}>
                <dt className="font-semibold">{f}</dt>
                <dd className="m-0">{FILL_IN_MEANINGS[f]}</dd>
              </div>
            ))}
          </dl>
          <p className="m-0 text-[13px] text-text-muted">Anything else in braces is refused.</p>
        </aside>
        {error ? (
          <div className="md:col-span-2">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : null}
        <div className="flex justify-end gap-2 md:col-span-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => mayClose() && close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : template ? "Save template" : "Add template"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
