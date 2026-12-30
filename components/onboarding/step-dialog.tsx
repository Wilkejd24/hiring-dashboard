"use client";

// The dialog that adds or changes one offboarding step: on the list in Settings, and on someone's offboarding.

import { useState, useTransition } from "react";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { ActionResult } from "@/data/core/result";
import { POSSESSION_LABELS, possessionKinds } from "@/data/offboarding/possession-kinds";
import { chosenWhos, STEP_DETAILS_MAX, STEP_TITLE_MAX, WHO_LABELS } from "@/data/offboarding/step-kinds";

export type Staff = { id: string; name: string }[];

/** As the boxes hold it; data/offboarding/step-input checks it. */
export type StepForm = { title: string; details: string; who: string; whoUserId: string; takesBack: string };

const EMPTY: StepForm = { title: "", details: "", who: "supervisor", whoUserId: "", takesBack: "" };

/** Which part a new step goes in, where the button that opened this didn't say. */
type When = { value: string; options: { key: string; label: string }[]; onChange: (key: string) => void };

/** `onSave` adds the step when there are no `values`, and changes it when there are. */
export function StepDialog({ staff, values, when, onSave, onClose }: { staff: Staff; values?: StepForm; when?: When; onSave: (form: StepForm) => Promise<ActionResult<unknown>>; onClose: () => void }) {
  const editing = values !== undefined;
  const [form, setForm] = useState<StepForm>(values ?? EMPTY);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const mayClose = useUnsavedGuard(useChanged(form) && !saving, "Discard your changes to this step?");
  const set = (key: keyof StepForm, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const describe = (key: string) => (errors[key] ? { "aria-invalid": true as const, "aria-describedby": `step-${key}-error` } : {});

  function save() {
    setError(null);
    startSaving(async () => {
      const result = await onSave(form).catch(() => null);
      if (result?.ok) {
        onClose();
        return announceSaved(editing ? "Step saved" : "Step added");
      }
      const fields = result?.error.fields ?? {};
      setErrors(fields);
      if (!Object.keys(fields).length) setError(result?.error.message ?? CONNECTION);
    });
  }

  return (
    <Dialog open onClose={() => !saving && onClose()} title={editing ? "Edit step" : "Add a step"} testId="step-dialog">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) save();
        }}
      >
        <div>
          <label htmlFor="step-title" className="eyebrow block">
            Title
          </label>
          <input id="step-title" className={inputClass} value={form.title} maxLength={STEP_TITLE_MAX} disabled={saving} onChange={(e) => set("title", e.target.value)} {...describe("title")} />
          <FieldError id="step-title-error" message={errors.title} />
        </div>
        <div>
          <label htmlFor="step-details" className="eyebrow block">
            Details (optional)
          </label>
          <textarea id="step-details" rows={3} className={inputClass} value={form.details} maxLength={STEP_DETAILS_MAX} disabled={saving} onChange={(e) => set("details", e.target.value)} {...describe("details")} />
          <FieldError id="step-details-error" message={errors.details} />
        </div>
        {when ? (
          <div>
            <label htmlFor="step-when" className="eyebrow block">
              When
            </label>
            <select id="step-when" className={inputClass} value={when.value} disabled={saving} onChange={(e) => when.onChange(e.target.value)}>
              {when.options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div>
          <label htmlFor="step-who" className="eyebrow block">
            Who does it
          </label>
          <select id="step-who" className={inputClass} value={form.who} disabled={saving} onChange={(e) => set("who", e.target.value)} {...describe("who")}>
            {chosenWhos.map((who) => (
              <option key={who} value={who}>
                {WHO_LABELS[who]}
              </option>
            ))}
          </select>
          <FieldError id="step-who-error" message={errors.who} />
        </div>
        {form.who === "user" ? (
          <div>
            <label htmlFor="step-user" className="eyebrow block">
              Staff member
            </label>
            <select id="step-user" className={inputClass} value={form.whoUserId} disabled={saving} onChange={(e) => set("whoUserId", e.target.value)} {...describe("whoUserId")}>
              <option value="">Choose a staff member</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
              {form.whoUserId && !staff.some((u) => u.id === form.whoUserId) ? <option value={form.whoUserId}>A staff member who is no longer active</option> : null}
            </select>
            <FieldError id="step-whoUserId-error" message={errors.whoUserId} />
          </div>
        ) : null}
        <div>
          <label htmlFor="step-takes-back" className="eyebrow block">
            Takes back
          </label>
          <select id="step-takes-back" className={inputClass} value={form.takesBack} disabled={saving} onChange={(e) => set("takesBack", e.target.value)} {...describe("takesBack")}>
            <option value="">Nothing</option>
            {possessionKinds.map((kind) => (
              <option key={kind} value={kind}>
                {POSSESSION_LABELS[kind]}
              </option>
            ))}
          </select>
          <p className="mt-1 text-sm text-text-muted">A step that takes something back is left out for someone who never had it.</p>
          <FieldError id="step-takesBack-error" message={errors.takesBack} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => mayClose() && onClose()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save step" : "Add step"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
