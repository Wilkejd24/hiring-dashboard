"use client";

// The Add step and Edit step dialog of the offboarding list, and Remove.

import { useState, useTransition } from "react";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { POSSESSION_LABELS, possessionKinds } from "@/data/offboarding/possession-kinds";
import { chosenWhos, STEP_DETAILS_MAX, STEP_TITLE_MAX, WHO_LABELS, type StepPart } from "@/data/offboarding/step-kinds";
import { addStepAction, removeStepAction, updateStepAction, type StepForm } from "./actions";

export type Staff = { id: string; name: string }[];

const EMPTY: StepForm = { title: "", details: "", who: "supervisor", whoUserId: "", takesBack: "" };

function StepDialog({ staff, part, id, values, onClose }: { staff: Staff; part?: StepPart; id?: string; values?: StepForm; onClose: () => void }) {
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
      const result = await (id ? updateStepAction(id, form) : addStepAction(part!, form)).catch(() => null);
      if (result?.ok) {
        onClose();
        return announceSaved(id ? "Step saved" : "Step added");
      }
      const fields = result?.error.fields ?? {};
      setErrors(fields);
      if (!Object.keys(fields).length) setError(result?.error.message ?? CONNECTION);
    });
  }

  return (
    <Dialog open onClose={() => !saving && onClose()} title={id ? "Edit step" : "Add a step"} testId="step-dialog">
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
            {saving ? "Saving…" : id ? "Save step" : "Add step"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function AddStepButton({ part, title, staff }: { part: StepPart; title: string; staff: Staff }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={textButton} aria-label={`Add a step to ${title}`} onClick={() => setOpen(true)}>
        Add a step
      </button>
      {open ? <StepDialog staff={staff} part={part} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function EditStepButton({ id, values, staff }: { id: string; values: StepForm; staff: Staff }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={textButton} aria-label={`Edit step ${values.title}`} onClick={() => setOpen(true)}>
        Edit
      </button>
      {open ? <StepDialog staff={staff} id={id} values={values} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function RemoveStepButton({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!window.confirm(`Remove "${title}" from the list? An offboarding already started keeps it.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await removeStepAction(id).catch(() => null);
      if (result?.ok) return announceSaved("Step removed");
      setError(result?.error.message ?? CONNECTION);
    });
  }

  return (
    <>
      <button type="button" className={textButton} disabled={pending} onClick={remove} aria-label={`Remove step ${title}`}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}
