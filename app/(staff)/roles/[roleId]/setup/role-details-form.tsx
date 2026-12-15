"use client";

import { useActionState } from "react";
import { updateRoleAction, type FormState } from "../../actions";
import { ErrorBox, FieldError, inputClass, primaryButton, submitKeepingText } from "../../ui";

/** E02-UX-19b: title and flags, saved with Save details; no new setup version. */
export function RoleDetailsForm({ role }: { role: { id: string; title: string; ministerial: boolean; worksWithMinors: boolean } }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(updateRoleAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;

  return (
    <form onSubmit={submitKeepingText(formAction)} noValidate>
      <input type="hidden" name="roleId" value={role.id} />
      <label htmlFor="role-title" className="mb-1 block text-sm font-semibold">
        Title
      </label>
      <input
        id="role-title"
        name="title"
        type="text"
        defaultValue={role.title}
        aria-invalid={fields.title ? true : undefined}
        aria-describedby={fields.title ? "role-title-error" : undefined}
        className={inputClass}
      />
      <FieldError id="role-title-error" message={fields.title} />
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-semibold">This role is</legend>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="ministerial" defaultChecked={role.ministerial} /> Ministerial
        </label>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" name="worksWithMinors" defaultChecked={role.worksWithMinors} /> Works with minors
        </label>
      </fieldset>
      <p className="mt-1 text-sm text-[#6d6a66]">Works-with-minors roles get a background-check checklist on each profile; no one is marked hired until it is cleared.</p>
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Save details…" : "Save details"}
        </button>
        <p role="status" aria-live="polite" className="text-sm">
          {state?.ok ? "Details saved." : ""}
        </p>
      </div>
    </form>
  );
}
