"use client";

import Link from "@/components/controls/link";
import { useActionState, useState } from "react";
import { updateApplicantAction } from "../../../candidate-actions";
import type { FormState } from "../../../../../../data/access/hiring-action-guard";
import { EmailInput, PhoneInput } from "@/components/controls/contact-inputs";
import { formatPhone } from "@/data/core/phone-format";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";

type Details = { applicationId: string; name: string; email: string; phone: string; source: string };

/** E02-UX-35, 36: Edit details. An email address of another applicant stays unsaved and names them. Opened from the header's More menu (story 8). */
export function EditDetailsDialog({ details, open, onClose }: { details: Details; open: boolean; onClose: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {saved ? "Details saved" : ""}
      </p>
      <Dialog open={open} onClose={onClose} title="Edit details" testId="edit-details-dialog">
        {open ? (
          <EditDetailsForm
            details={details}
            onCancel={onClose}
            onSaved={() => {
              // A second save re-announces: clear, then set on the next tick.
              setSaved(false);
              setTimeout(() => setSaved(true), 50);
              onClose();
            }}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function EditDetailsForm({ details, onCancel, onSaved }: { details: Details; onCancel: () => void; onSaved: () => void }) {
  const [values, setValues] = useState({ name: details.name, email: details.email, phone: formatPhone(details.phone), source: details.source });
  const [blurred, setBlurred] = useState<Record<string, string | null>>({});
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    const result = await updateApplicantAction(previous, formData);
    if (result?.ok) onSaved();
    return result;
  }, null);
  useUnsavedGuard(useChanged(values) && !pending, "Discard your changes to these details?");
  const error = state && !state.ok ? state.error : null;
  const fields: Record<string, string | undefined> = { ...(blurred.email ? { email: blurred.email } : {}), ...(blurred.phone ? { phone: blurred.phone } : {}), ...(error?.fields ?? {}) };
  const owner = error?.code === "email_taken" ? error.details : undefined;

  const field = (name: keyof typeof values, label: string, type = "text", hint?: string) => (
    <>
      <label htmlFor={`edit-${name}`} className="mt-3 mb-1 block text-sm font-semibold">
        {label}
      </label>
      {(() => {
        const shared = {
          id: `edit-${name}`,
          name,
          value: values[name],
          "aria-invalid": fields[name] ? (true as const) : undefined,
          "aria-describedby": fields[name] ? `edit-${name}-error` : hint ? `edit-${name}-hint` : undefined,
          className: inputClass,
        };
        const set = (value: string) => setValues((v) => ({ ...v, [name]: value }));
        const check = (message: string | null) => setBlurred((b) => ({ ...b, [name]: message }));
        if (type === "email") return <EmailInput {...shared} onValueChange={set} onCheck={check} />;
        if (type === "tel") return <PhoneInput {...shared} onValueChange={set} onCheck={check} />;
        return <input {...shared} type={type} onChange={(e) => set(e.target.value)} />;
      })()}
      {hint ? (
        <p id={`edit-${name}-hint`} className="mt-1 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {name === "email" && owner?.name ? (
        <div id="edit-email-error" className="mt-1.5">
          <ErrorBox>
            This email address belongs to{" "}
            {owner.applicationId && owner.roleId ? (
              <Link href={`/roles/${owner.roleId}/applications/${owner.applicationId}`} className="font-semibold underline underline-offset-4">
                {owner.name}
              </Link>
            ) : (
              owner.name
            )}
            . Use a different address, or check whether this is the same person.
          </ErrorBox>
        </div>
      ) : (
        <FieldError id={`edit-${name}-error`} message={fields[name]} />
      )}
    </>
  );

  return (
    <form onSubmit={submitKeepingText(formAction)} noValidate>
      <p className="text-sm text-text-muted">Changes apply to every application for this person.</p>
      <input type="hidden" name="applicationId" value={details.applicationId} />
      {field("name", "Name")}
      {field("email", "Email address", "email")}
      {field("phone", "Phone", "tel")}
      {field("source", "Source", "text", "Source belongs to this application only.")}
      {error && !error.fields ? (
        <div className="mt-3">
          <ErrorBox>{error.message}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Save…" : "Save"}
        </button>
      </div>
    </form>
  );
}
