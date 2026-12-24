"use client";

import { useActionState, useState } from "react";
import { EmailInput } from "@/app/ui/contact-inputs";
import { button as buttonClass } from "@/app/ui/styles";
import { addUserAction, type UserFormState } from "./actions";
import { RoleSelect, FieldError, inputClass } from "./fields";

function welcomeNote(welcome: "sent" | "failed" | undefined): string {
  if (welcome === "sent") return " The welcome email is on its way.";
  if (welcome === "failed") return " The welcome email could not be sent. To try again, open their name in the list and press “Send it”.";
  return "";
}

export function AddUserForm() {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(addUserAction, null);
  const [blurred, setBlurred] = useState<string | null>(null);
  const fields: Record<string, string | undefined> = { ...(blurred ? { email: blurred } : {}), ...(state && !state.ok ? (state.error.fields ?? {}) : {}) };
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;
  // Story 19.24: ticked at the start, and again for the next person.
  const [welcome, setWelcome] = useState(true);
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    if (state?.ok) setWelcome(true);
  }

  return (
    // A new key after each success clears the inputs.
    <form
      key={state?.ok ? state.data.id : "new"}
      action={formAction}
      className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card"
      noValidate
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="add-email" className="eyebrow">
          Email address
        </label>
        <EmailInput
          id="add-email"
          name="email"
          required
          onCheck={setBlurred}
          aria-invalid={fields.email ? true : undefined}
          aria-describedby={fields.email ? "add-email-error" : undefined}
          className={inputClass}
        />
        <FieldError id="add-email-error" message={fields.email} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="add-name" className="eyebrow">
          Name (optional)
        </label>
        <input
          id="add-name"
          name="name"
          type="text"
          autoComplete="off"
          aria-invalid={fields.name ? true : undefined}
          aria-describedby={fields.name ? "add-name-error" : "add-name-hint"}
          className={inputClass}
        />
        <p id="add-name-hint" className="text-sm">
          Left blank, the name comes from the email address.
        </p>
        <FieldError id="add-name-error" message={fields.name} />
      </div>
      <RoleSelect id="add-role" defaultValue="staff" error={fields.appRole} />
      <label className="flex min-h-11 items-center gap-3 text-base">
        <input type="checkbox" name="welcome" defaultChecked={welcome} onChange={(e) => setWelcome(e.target.checked)} className="size-5 shrink-0 accent-(--accent)" />
        Email them how to sign in
      </label>
      {formError ? (
        <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
          {formError}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonClass()} self-start`}
      >
        {pending ? "Adding…" : welcome ? "Add and email" : "Add person"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state?.ok ? `Added ${state.data.name}.${welcomeNote(state.data.welcome)}` : ""}
      </p>
    </form>
  );
}
