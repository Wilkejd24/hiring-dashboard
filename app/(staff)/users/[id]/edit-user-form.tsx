"use client";

import { useActionState } from "react";
import type { AppRole } from "@/src/identity/permissions";
import { setUserActiveAction, updateUserAction, type UserFormState } from "../actions";
import { FieldError, inputClass, RoleSelect } from "../fields";

function formError(state: UserFormState): string | null {
  return state && !state.ok && !state.error.fields ? state.error.message : null;
}

export function EditUserForm({ id, name, appRole }: { id: string; name: string; appRole: AppRole }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(updateUserAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const error = formError(state);

  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-md border border-alabaster bg-white p-6" noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-col gap-1">
        <label htmlFor="edit-name" className="eyebrow">
          Name
        </label>
        <input
          id="edit-name"
          name="name"
          type="text"
          defaultValue={name}
          required
          aria-invalid={fields.name ? true : undefined}
          aria-describedby={fields.name ? "edit-name-error" : undefined}
          className={inputClass}
        />
        <FieldError id="edit-name-error" message={fields.name} />
      </div>
      <RoleSelect id="edit-role" defaultValue={appRole} error={fields.appRole} />
      {error ? (
        <p role="alert" className="border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-terracotta px-5 py-2.5 text-base font-bold text-white no-underline enabled:hover:bg-terracotta-hover disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state?.ok ? "Saved." : ""}
      </p>
    </form>
  );
}

export function ActiveForm({ id, active, isSelf }: { id: string; active: boolean; isSelf: boolean }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(setUserActiveAction, null);
  const error = state && !state.ok ? state.error.message : null;
  const label = active ? (isSelf ? "Deactivate my account" : "Deactivate user") : "Reactivate user";

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      {error ? (
        <p role="alert" className="border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={`self-start rounded-md px-5 py-2.5 text-base font-bold disabled:cursor-not-allowed disabled:opacity-70 ${
          active ? "border-2 border-clay bg-white text-charcoal enabled:hover:bg-alabaster" : "bg-terracotta text-white enabled:hover:bg-terracotta-hover"
        }`}
      >
        {pending ? "Saving…" : label}
      </button>
    </form>
  );
}
