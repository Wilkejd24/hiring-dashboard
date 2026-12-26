"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { onboardingTemplateNameSchema, TEMPLATE_NAME_MAX } from "@/data/hiring/onboarding-template-model";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { createTemplateAction, renameTemplateAction, restoreTemplateAction, retireTemplateAction } from "./actions";

/** The Onboarding templates' controls (story 8.3): New template, Rename, Retire and Restore. Never delete. */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

/** Open state for one dialog; closing hands focus back to the button that opened it. */
function useOpener() {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  };
  return { button, open, show: () => setOpen(true), close };
}

/** Focuses `id` once the page has re-rendered, or `fallbackId`. */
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

export const retireButtonId = (id: string, retired: boolean) => `${retired ? "restore" : "retire"}-onboarding-template-${id}`;

/** E08-REQ-15: a new template, empty or a copy of an existing one's tasks. */
export function NewTemplateButton({ templates }: { templates: { id: string; name: string }[] }) {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={primaryButton} onClick={show}>
        + New template
      </button>
      {open ? <NewTemplateDialog templates={templates} onClose={close} /> : null}
    </>
  );
}

function NewTemplateDialog({ templates, onClose }: { templates: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const mayClose = useUnsavedGuard((name !== "" || copyFrom !== "") && !saving, "Discard this new template?");

  function close() {
    if (saving) return;
    onClose();
  }

  function save() {
    setError(null);
    const parsed = onboardingTemplateNameSchema.safeParse({ name });
    if (!parsed.success) return setFieldError(parsed.error.issues[0]?.message);
    setFieldError(undefined);
    startSaving(async () => {
      try {
        const result = await createTemplateAction(parsed.data.name, copyFrom || null);
        if (result.ok) {
          onClose();
          announceSaved("Template added");
          router.push(`/settings/onboarding/${result.data.id}`);
          return;
        }
        if (result.error.fields?.name) setFieldError(result.error.fields.name);
        else setError(result.error.message);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <Dialog open onClose={close} title="New template" testId="new-onboarding-template-dialog">
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) save();
        }}
      >
        <div>
          <label htmlFor="onboarding-template-name" className="eyebrow block">
            Name
          </label>
          <input
            id="onboarding-template-name"
            className={inputClass}
            value={name}
            maxLength={TEMPLATE_NAME_MAX}
            disabled={saving}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "onboarding-template-name-error" : undefined}
          />
          <FieldError id="onboarding-template-name-error" message={fieldError} />
        </div>
        <div>
          <label htmlFor="onboarding-template-copy" className="eyebrow block">
            Start from
          </label>
          <select id="onboarding-template-copy" className={inputClass} value={copyFrom} disabled={saving} onChange={(e) => setCopyFrom(e.target.value)}>
            <option value="">A blank template</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                A copy of {t.name}
              </option>
            ))}
          </select>
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => mayClose() && close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Adding…" : "Add template"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** E08-REQ-15: rename. `updatedAt` (ISO) goes back with the change, so a template changed since the page loaded is refused. */
export function RenameTemplateButton({ template }: { template: { id: string; name: string; updatedAt: string } }) {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={show}>
        Rename
      </button>
      {open ? <RenameDialog template={template} onClose={close} /> : null}
    </>
  );
}

function RenameDialog({ template, onClose }: { template: { id: string; name: string; updatedAt: string }; onClose: () => void }) {
  const [name, setName] = useState(template.name);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const mayClose = useUnsavedGuard(name !== template.name && !saving, "Discard your changes to this name?");

  function close() {
    if (saving) return;
    onClose();
  }

  function save() {
    setError(null);
    const parsed = onboardingTemplateNameSchema.safeParse({ name });
    if (!parsed.success) return setFieldError(parsed.error.issues[0]?.message);
    setFieldError(undefined);
    startSaving(async () => {
      try {
        const result = await renameTemplateAction(template.id, parsed.data.name, template.updatedAt);
        if (result.ok) {
          onClose();
          announceSaved("Template renamed");
          return;
        }
        if (result.error.fields?.name) setFieldError(result.error.fields.name);
        else setError(result.error.message);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <Dialog open onClose={close} title="Rename template" testId="rename-onboarding-template-dialog">
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) save();
        }}
      >
        <div>
          <label htmlFor="rename-onboarding-template-name" className="eyebrow block">
            Name
          </label>
          <input
            id="rename-onboarding-template-name"
            className={inputClass}
            value={name}
            maxLength={TEMPLATE_NAME_MAX}
            disabled={saving}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "rename-onboarding-template-name-error" : undefined}
          />
          <FieldError id="rename-onboarding-template-name-error" message={fieldError} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => mayClose() && close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : "Save name"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** E08-REQ-15, 21: Retire (no longer offered when starting onboarding) or Restore. */
export function RetireRestoreButton({ template, retired }: { template: { id: string; name: string; updatedAt: string }; retired: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = retired ? "Restore" : "Retire";

  function act() {
    setError(null);
    startTransition(async () => {
      try {
        const result = retired ? await restoreTemplateAction(template.id, template.updatedAt) : await retireTemplateAction(template.id, template.updatedAt);
        if (!result.ok) return setError(result.error.message);
        announceSaved(retired ? "Template restored" : "Template retired");
        focusWhenShown(retireButtonId(template.id, !retired), `${retired ? "active" : "retired"}-onboarding-templates-heading`);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <button id={retireButtonId(template.id, retired)} type="button" className={secondaryButton} disabled={pending} onClick={act} aria-label={`${label} ${template.name}`}>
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
