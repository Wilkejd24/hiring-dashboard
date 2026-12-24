"use client";

import { useActionState } from "react";
import { button as buttonClass } from "@/app/ui/styles";
import type { AppRole } from "@/src/identity/permissions";
import { setCommunicationsAccessAction, setFinanceAccessAction, setUserActiveAction, updateUserAction, type UserFormState } from "../actions";
import { FieldError, inputClass, RoleSelect } from "../fields";

function formError(state: UserFormState): string | null {
  return state && !state.ok && !state.error.fields ? state.error.message : null;
}

const CALENDAR_NOTICE = " They connected the hiring calendar, and new interviews still go on it. Connect another account in Settings › Calendar.";

/** Story 19.1: what happens to the interviews of someone who just lost hiring access. */
function interviewNotice(count: number | undefined): string {
  if (!count) return "";
  const what = count === 1 ? "1 upcoming interview. It is" : `${count} upcoming interviews. They are`;
  return ` They are still on ${what} left as it is, and they get no more email about it.`;
}

export function EditUserForm({ id, name, appRole }: { id: string; name: string; appRole: AppRole }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(updateUserAction, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const error = formError(state);

  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" noValidate>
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
        <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonClass()} self-start`}
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state?.ok ? `Saved.${interviewNotice(state.data.upcomingInterviews)}${state.data.connectedHiringCalendar ? CALENDAR_NOTICE : ""}` : ""}
      </p>
    </form>
  );
}

export function ActiveForm({ id, active, isSelf }: { id: string; active: boolean; isSelf: boolean }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(setUserActiveAction, null);
  const error = state && !state.ok ? state.error.message : null;
  const label = active ? (isSelf ? "Deactivate my account" : "Deactivate person") : "Reactivate person";

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      {error ? (
        <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonClass({ variant: active ? "secondary" : "primary" })} self-start`}
      >
        {pending ? "Saving…" : label}
      </button>
    </form>
  );
}

/** Story 21.1: finance access, apart from the app role. */
export function FinanceSwitch({ id, on }: { id: string; on: boolean }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(setFinanceAccessAction, null);
  const error = state && !state.ok ? state.error.message : null;

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="on" value={on ? "false" : "true"} />
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span id="finance-label" className="font-semibold">
            Finance access
          </span>
          <span id="finance-line" className="text-sm text-text-muted">
            Sees every receipt and trip handed in, and marks them paid back.
          </span>
        </div>
        <button
          type="submit"
          role="switch"
          aria-checked={on}
          aria-labelledby="finance-label"
          aria-describedby="finance-line"
          disabled={pending}
          className="flex min-h-11 min-w-14 shrink-0 cursor-pointer items-center justify-end border-0 bg-transparent p-0 disabled:opacity-50"
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "justify-end bg-accent" : "justify-start bg-border-strong"}`}>
            <span className="size-6 rounded-full bg-(--knob) shadow-card" />
          </span>
        </button>
      </div>
      {error ? (
        <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Story 22.1: communications access, apart from the app role. */
export function CommunicationsSwitch({ id, on }: { id: string; on: boolean }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(setCommunicationsAccessAction, null);
  const error = state && !state.ok ? state.error.message : null;

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="on" value={on ? "false" : "true"} />
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span id="communications-label" className="font-semibold">
            Communications access
          </span>
          <span id="communications-line" className="text-sm text-text-muted">
            Adds to the communications plan, changes it and sets it up.
          </span>
        </div>
        <button
          type="submit"
          role="switch"
          aria-checked={on}
          aria-labelledby="communications-label"
          aria-describedby="communications-line"
          disabled={pending}
          className="flex min-h-11 min-w-14 shrink-0 cursor-pointer items-center justify-end border-0 bg-transparent p-0 disabled:opacity-50"
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "justify-end bg-accent" : "justify-start bg-border-strong"}`}>
            <span className="size-6 rounded-full bg-(--knob) shadow-card" />
          </span>
        </button>
      </div>
      {error ? (
        <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
          {error}
        </p>
      ) : null}
    </form>
  );
}
