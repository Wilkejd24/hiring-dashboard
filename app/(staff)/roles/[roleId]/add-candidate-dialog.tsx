"use client";

import { useActionState, useState } from "react";
import { acceptsByName, DOCUMENT_ACCEPT } from "@/data/core/document-types";
import { addCandidateAction, type AddCandidateState } from "../candidate-actions";
import { EmailInput, PhoneInput } from "@/components/controls/contact-inputs";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";

/**
 * E02-UX-73..78: + Add candidate. A matching email address first shows the
 * Same person notice; the second Add candidate links the application to that
 * person. Editing the email address after the notice asks again.
 */
export function AddCandidateButton({ roleId, roleTitle, compact = false }: { roleId: string; roleTitle: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={primaryButton} onClick={() => setOpen(true)}>
        <span>
          + Add<span className={compact ? "max-[759px]:sr-only" : undefined}> candidate</span>
        </span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Add a candidate to ${roleTitle}`} testId="add-candidate-dialog">
        {open ? <AddCandidateForm roleId={roleId} onCancel={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}

function AddCandidateForm({ roleId, onCancel }: { roleId: string; onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<AddCandidateState, FormData>(addCandidateAction, null);
  const [emailEdited, setEmailEdited] = useState(false);
  // Email and phone are checked on blur; the server checks again on submit.
  const [blurred, setBlurred] = useState<Record<string, string | null>>({});
  // Controlled, so the typed text survives the Same person round trip and errors (E02-UX-99).
  const [values, setValues] = useState<Record<string, string>>({ name: "", email: "", phone: "", source: "" });
  // The browser's pre-check of the resume (E02-REQ-20): refused without uploading; the server checks again.
  const [resumeError, setResumeError] = useState<string | null>(null);
  // A server refusal of the resume no longer applies once another file is chosen (until the next submit).
  const [resumeChanged, setResumeChanged] = useState(false);
  const [hasResume, setHasResume] = useState(false);
  useUnsavedGuard((useChanged(values) || hasResume) && !pending, "Discard this unsaved candidate?");
  const samePerson = state?.ok && !emailEdited ? state.data.samePerson : null;
  const { resume: serverResume, ...serverFields } = state && !state.ok ? (state.error.fields ?? {}) : {};
  if (serverResume && !resumeChanged) serverFields.resume = serverResume;
  const fields: Record<string, string | undefined> = { ...(blurred.email ? { email: blurred.email } : {}), ...(blurred.phone ? { phone: blurred.phone } : {}), ...serverFields, ...(resumeError ? { resume: resumeError } : {}) };
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;
  const field = (name: string, label: string, opts: { type?: string; hint?: string; required?: boolean; list?: string } = {}) => (
    <>
      <label htmlFor={`add-${name}`} className="mt-3 mb-1 block text-sm font-semibold">
        {label} {opts.required ? <span className="font-normal text-text-muted">(required)</span> : null}
      </label>
      {(() => {
        const shared = {
          id: `add-${name}`,
          name,
          value: values[name],
          "aria-invalid": fields[name] ? (true as const) : undefined,
          "aria-describedby": [opts.hint ? `add-${name}-hint` : "", fields[name] ? `add-${name}-error` : ""].filter(Boolean).join(" ") || undefined,
          className: inputClass,
        };
        const set = (value: string) => {
          setValues((v) => ({ ...v, [name]: value }));
          if (name === "email") setEmailEdited(true);
        };
        const check = (message: string | null) => setBlurred((b) => ({ ...b, [name]: message }));
        if (opts.type === "email") return <EmailInput {...shared} onValueChange={set} onCheck={check} />;
        if (opts.type === "tel") return <PhoneInput {...shared} onValueChange={set} onCheck={check} />;
        return <input {...shared} type="text" list={opts.list} autoComplete="off" onChange={(e) => set(e.target.value)} />;
      })()}
      {opts.hint ? (
        <p id={`add-${name}-hint`} className="mt-1 text-sm text-text-muted">
          {opts.hint}
        </p>
      ) : null}
      <FieldError id={`add-${name}-error`} message={fields[name]} />
    </>
  );

  return (
    <form onSubmit={submitKeepingText(formAction, () => {
        setEmailEdited(false);
        setResumeChanged(false);
      })} noValidate>
      <input type="hidden" name="roleId" value={roleId} />
      <input type="hidden" name="confirmSamePerson" value={samePerson ? "true" : "false"} />
      {field("name", "Name", { required: true })}
      {field("email", "Email address", { type: "email", hint: "Without one, the candidate can't get messages." })}
      {field("phone", "Phone", { type: "tel" })}
      {field("source", "Source", { list: "candidate-sources" })}
      <datalist id="candidate-sources">
        <option value="Referral" />
        <option value="Church website" />
        <option value="Job board" />
      </datalist>
      <label htmlFor="add-resume" className="mt-3 mb-1 block text-sm font-semibold">
        Resume
      </label>
      <input
        id="add-resume"
        name="resume"
        type="file"
        accept={DOCUMENT_ACCEPT}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const check = file ? acceptsByName(file.name, file.size) : null;
          setResumeError(check && !check.ok ? check.message : null);
          setResumeChanged(true);
          setHasResume(Boolean(file));
        }}
        aria-invalid={fields.resume ? true : undefined}
        aria-describedby={["add-resume-hint", fields.resume ? "add-resume-error" : ""].filter(Boolean).join(" ")}
        className="block w-full rounded-(--radius) border-2 border-dashed border-border bg-surface-subtle px-3 py-2.5 text-sm text-text file:mr-3 file:rounded-(--radius) file:border file:border-border-strong file:bg-surface file:px-3 file:py-1 file:text-sm file:font-semibold"
      />
      <p id="add-resume-hint" className="mt-1 text-sm text-text-muted">
        PDF, Word, OpenDocument, text, JPEG or PNG · up to 25 MB
      </p>
      <FieldError id="add-resume-error" message={fields.resume} />
      {samePerson ? (
        <div
          role="status"
          className="mt-3 rounded-md border border-l-4 border-sage bg-[color-mix(in_srgb,var(--ccc-sage)_12%,var(--tint))] px-3 py-2.5 text-sm"
          data-testid="same-person"
        >
          Same person: <b>{samePerson.name}</b>
          {samePerson.otherRoles.length > 0 ? ` also applied for ${samePerson.otherRoles.join(", ")}` : " is already an applicant"}. This
          application will be linked to {samePerson.name}&apos;s record.
        </div>
      ) : null}
      {formError ? (
        <div className="mt-3">
          <ErrorBox>{formError}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || resumeError !== null}>
          {pending ? "Add candidate…" : "Add candidate"}
        </button>
      </div>
    </form>
  );
}
