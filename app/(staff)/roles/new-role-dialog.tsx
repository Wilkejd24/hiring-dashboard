"use client";

import { useActionState, useState } from "react";
import { createRoleAction } from "./role-actions";
import type { FormState } from "../../../data/access/hiring-action-guard";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useUnsavedGuard, useFormChanged } from "@/components/unsaved-work/leaving";

/** E02-UX-04: + New role → title and the two flags → Create draft. */
export function NewRoleButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={primaryButton} data-opens onClick={() => setOpen(true)}>
        + New role
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New role" testId="new-role-dialog">
        <NewRoleForm onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function NewRoleForm({ onCancel }: { onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(createRoleAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;
  const { ref: form, changed, onChange } = useFormChanged();
  useUnsavedGuard(changed && !pending, "Discard this unsaved role?");

  return (
    <form ref={form} onChange={onChange} onSubmit={submitKeepingText(formAction)} noValidate className="flex flex-col">
      <label htmlFor="new-role-title" className="mt-3 mb-1 text-sm font-semibold">
        Title <span className="font-normal text-text-muted">(required)</span>
      </label>
      <input
        id="new-role-title"
        name="title"
        type="text"
        placeholder="Youth Pastor"
        autoComplete="off"
        aria-invalid={fields.title ? true : undefined}
        aria-describedby={fields.title ? "new-role-title-error" : undefined}
        className={inputClass}
      />
      <FieldError id="new-role-title-error" message={fields.title} />
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-semibold">This role is</legend>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="worksWithMinors" /> Works with minors
        </label>
      </fieldset>
      <p className="mt-2 text-sm text-text-muted">
        The role starts as a Draft with the standard stages. You can change them before you open it.
      </p>
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Create draft…" : "Create draft"}
        </button>
      </div>
    </form>
  );
}
