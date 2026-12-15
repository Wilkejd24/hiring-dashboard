"use client";

import { useActionState } from "react";
import { PUBLIC_DESCRIPTION_MAX_LENGTH } from "@/src/hiring/model";
import { updateRolePublicAction, type FormState } from "../../actions";
import { ErrorBox, FieldError, inputClass, primaryButton, submitKeepingText } from "../../ui";

/** E04-REQ-01: "Take applications online" and the public description shown on /jobs. */
export function OnlineApplicationsForm({
  role,
}: {
  role: { id: string; publicDescription: string | null; takesApplications: boolean };
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(updateRolePublicAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;

  return (
    <form onSubmit={submitKeepingText(formAction)} noValidate data-testid="online-applications-form">
      <input type="hidden" name="roleId" value={role.id} />
      <label className="flex items-center gap-2 text-base">
        <input type="checkbox" name="takesApplications" defaultChecked={role.takesApplications} /> Take applications online
      </label>
      <label htmlFor="role-public-description" className="mb-1 mt-3 block text-sm font-semibold">
        Public description
      </label>
      <textarea
        id="role-public-description"
        name="publicDescription"
        rows={8}
        maxLength={PUBLIC_DESCRIPTION_MAX_LENGTH}
        defaultValue={role.publicDescription ?? ""}
        aria-invalid={fields.publicDescription ? true : undefined}
        aria-describedby={fields.publicDescription ? "role-public-description-error" : "role-public-description-hint"}
        className={inputClass}
      />
      <p id="role-public-description-hint" className="mt-1 text-sm text-[#6d6a66]">
        Plain text; line breaks are kept. Anyone can read it on the jobs page.
      </p>
      <FieldError id="role-public-description-error" message={fields.publicDescription} />
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Save…" : "Save"}
        </button>
        <p role="status" aria-live="polite" className="text-sm">
          {state?.ok ? "Saved." : ""}
        </p>
      </div>
    </form>
  );
}
