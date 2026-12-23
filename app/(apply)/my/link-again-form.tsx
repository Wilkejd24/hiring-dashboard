"use client";

import { useRef, useState, type FormEvent } from "react";
import { EmailInput } from "@/app/ui/contact-inputs";
import { emailError } from "@/src/core/email-format";

type Answer = { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

/**
 * E04-REQ-19: "Email me my link again". Posts `{email, website}` to
 * `/my/link-again`; every accepted request shows the same answer, whether or
 * not the email is known. `website` is a honeypot people never see.
 */
export function LinkAgainForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const status = useRef<HTMLDivElement>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const invalid = emailError(String(data.get("email") ?? ""), true);
    if (invalid) {
      setError(invalid);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/my/link-again", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: String(data.get("email") ?? ""), website: String(data.get("website") ?? "") }),
      });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (answer?.ok) {
        setDone(answer.message);
        setTimeout(() => status.current?.focus(), 0);
        return;
      }
      setError(answer?.error.message ?? "We couldn't send your link. Try again in a few minutes.");
    } catch {
      setError("We couldn't send your link. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div ref={status} tabIndex={-1} role="status" className="mt-3 rounded-(--radius) border border-l-4 border-success-text bg-surface p-4" data-testid="link-again-done">
        <p className="font-bold">{done}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-3 flex flex-col gap-4" data-testid="link-again-form">
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden">
        <label htmlFor="link-again-website">Website</label>
        <input id="link-again-website" type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <div>
        <label htmlFor="link-again-email" className="mb-1 block text-sm font-semibold">
          Email address
        </label>
        <EmailInput
          id="link-again-email"
          name="email"
          required
          onCheck={setError}
          maxLength={254}
          className="block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "link-again-error" : undefined}
        />
      </div>
      {error ? (
        <div id="link-again-error" role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid="link-again-error">
          {error}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Sending…" : "Email me my link again"}
      </button>
    </form>
  );
}
