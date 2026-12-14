"use client";

import { useActionState } from "react";
import { requestSignInLinkAction, type SignInFormState } from "@/src/identity/actions";

export function SignInForm() {
  const [state, formAction, pending] = useActionState<SignInFormState, FormData>(requestSignInLinkAction, {});

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <label htmlFor="email" className="eyebrow">
        Church email address
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        aria-describedby={state.error ? "email-error" : undefined}
        aria-invalid={state.error ? true : undefined}
        className="rounded-md border border-espresso/40 bg-white px-3 py-2 text-base text-charcoal"
      />
      {state.error ? (
        <p id="email-error" className="text-sm font-semibold text-clay" role="alert">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-terracotta px-5 py-2.5 text-base font-bold text-white no-underline enabled:hover:bg-terracotta-hover disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state.message ?? ""}
      </p>
    </form>
  );
}
