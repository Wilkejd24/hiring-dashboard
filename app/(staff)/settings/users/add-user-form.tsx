"use client";

import { useActionState } from "react";
import { addUserAction, type UserFormState } from "./actions";
import { RoleSelect, FieldError, inputClass } from "./fields";

export function AddUserForm() {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(addUserAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const formError = state && !state.ok && !state.error.fields ? state.error.message : null;

  return (
    // A new key after each success clears the inputs.
    <form
      key={state?.ok ? state.data.id : "new"}
      action={formAction}
      className="flex flex-col gap-4 rounded-md border border-alabaster bg-white p-6"
      noValidate
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="add-email" className="eyebrow">
          Email address
        </label>
        <input
          id="add-email"
          name="email"
          type="email"
          autoComplete="off"
          required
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
      <RoleSelect id="add-role" defaultValue="interviewer" error={fields.appRole} />
      {formError ? (
        <p role="alert" className="border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
          {formError}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-terracotta px-5 py-2.5 text-base font-bold text-white no-underline enabled:hover:bg-terracotta-hover disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Adding…" : "Add user"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state?.ok ? `Added ${state.data.name}.` : ""}
      </p>
    </form>
  );
}
