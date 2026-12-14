"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { updateApplicantAction, type FormState } from "../../../actions";
import { Dialog, ErrorBox, FieldError, inputClass, primaryButton, submitKeepingText, textButton } from "../../../ui";

type Details = { applicationId: string; name: string; email: string; phone: string; source: string };

/** E02-UX-35, 36: Edit details. An email address of another applicant stays unsaved and names them. */
export function EditDetailsButton({ details, defaultOpen }: { details: Details; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const close = () => {
    setOpen(false);
    // "Add email address" opens the dialog through ?edit=details; drop it on close.
    if (defaultOpen) router.replace(pathname, { scroll: false });
  };

  return (
    <>
      <button
        type="button"
        className={textButton}
        onClick={() => {
          setSaved(false);
          setOpen(true);
        }}
      >
        Edit
      </button>
      <p role="status" aria-live="polite" className="sr-only">
        {saved ? "Details saved" : ""}
      </p>
      <Dialog open={open} onClose={close} title="Edit details" testId="edit-details-dialog">
        {open ? (
          <EditDetailsForm
            details={details}
            onCancel={close}
            onSaved={() => {
              setSaved(true);
              close();
            }}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function EditDetailsForm({ details, onCancel, onSaved }: { details: Details; onCancel: () => void; onSaved: () => void }) {
  const [values, setValues] = useState({ name: details.name, email: details.email, phone: details.phone, source: details.source });
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    const result = await updateApplicantAction(previous, formData);
    if (result?.ok) onSaved();
    return result;
  }, null);
  const error = state && !state.ok ? state.error : null;
  const fields = error?.fields ?? {};
  const owner = error?.code === "email_taken" ? error.details : undefined;

  const field = (name: keyof typeof values, label: string, type = "text", hint?: string) => (
    <>
      <label htmlFor={`edit-${name}`} className="mt-3 mb-1 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={`edit-${name}`}
        name={name}
        type={type}
        value={values[name]}
        onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
        aria-invalid={fields[name] ? true : undefined}
        aria-describedby={fields[name] ? `edit-${name}-error` : hint ? `edit-${name}-hint` : undefined}
        className={inputClass}
      />
      {hint ? (
        <p id={`edit-${name}-hint`} className="mt-1 text-sm text-[#6d6a66]">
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
      <p className="text-sm text-[#6d6a66]">Changes apply to every application for this person.</p>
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
