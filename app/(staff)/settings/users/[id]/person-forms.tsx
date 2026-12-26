"use client";

import { useActionState, useState, useTransition } from "react";
import { button, input } from "@/components/controls/styles";
import { setUserActiveAction, updateUserAction, type UserFormState } from "../actions";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { FormError } from "../fields";

const FAILED = "Couldn’t save. Check your connection and try again.";

export function NameForm({ id, name }: { id: string; name: string }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [kept, setKept] = useState(name);
  useUnsavedGuard(value.trim() !== kept.trim() && !pending, "Discard your changes to this name?");
  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await updateUserAction(id, { name: value }).catch(() => null);
          if (result?.ok) setKept(value);
          setError(result?.ok ? null : (result?.error.fields?.name ?? result?.error.message ?? FAILED));
        });
      }}
    >
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <label htmlFor="edit-name" className="eyebrow">
          Name
        </label>
        <input id="edit-name" type="text" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? "edit-name-error" : undefined} className={input} />
      </div>
      <button type="submit" disabled={pending} className={button({ variant: "secondary" })}>
        {pending ? "Saving…" : "Save name"}
      </button>
      {error ? (
        <div id="edit-name-error" className="w-full">
          <FormError>{error}</FormError>
        </div>
      ) : null}
    </form>
  );
}

export function ActiveForm({ id, active, isSelf }: { id: string; active: boolean; isSelf: boolean }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(setUserActiveAction, null);
  const label = active ? (isSelf ? "Deactivate my account" : "Deactivate person") : "Reactivate person";
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <FormError>{state && !state.ok ? state.error.message : null}</FormError>
      <button type="submit" disabled={pending} className={`${button({ variant: active ? "secondary" : "primary" })} self-start`}>
        {pending ? "Saving…" : label}
      </button>
    </form>
  );
}
