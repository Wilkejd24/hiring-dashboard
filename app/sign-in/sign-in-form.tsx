"use client";

import { useActionState, useState } from "react";
import { EmailInput } from "@/app/ui/contact-inputs";
import { requestSignInLinkAction, type SignInFormState } from "@/src/identity/actions";

export function SignInForm({ next = "/" }: { next?: string }) {
  const [state, formAction, pending] = useActionState<SignInFormState, FormData>(requestSignInLinkAction, {});
  const [blurred, setBlurred] = useState<string | null>(null);
  const error = blurred ?? state.error;

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email" className="eyebrow">
        Church email address
      </label>
      <EmailInput
        id="email"
        name="email"
        required
        onCheck={setBlurred}
        aria-describedby={error ? "email-error" : undefined}
        aria-invalid={error ? true : undefined}
        className="block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid"
      />
      {error ? (
        <p id="email-error" className="text-sm font-semibold text-danger-text" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-5 text-base font-semibold text-white no-underline enabled:hover:border-accent-hover enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state.message ?? ""}
      </p>
    </form>
  );
}
