"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { EmailInput } from "@/app/ui/contact-inputs";
import { requestSignInLinkAction, signInWithCodeAction, type CodeFormState, type SignInFormState } from "@/src/identity/actions";

const primary =
  "min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-5 text-base font-semibold text-white no-underline enabled:hover:border-accent-hover enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70";
const field =
  "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const quiet = "min-h-11 cursor-pointer px-1 text-base font-semibold text-accent underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-70";

/** What the page says when it is opened again: the same words as just after asking (story 19.21). */
const CHECK_EMAIL = "The email starts with a 6-digit code: type it here, or tap the link. Both last 15 minutes.";

/**
 * Sign-in in two steps on one page: the address, then the code that was emailed. `asked` is the address this browser
 * asked with, from its cookie, so the second step is still there after the phone reloads the page.
 */
export function SignInPanel({ next, refused, asked, icon }: { next: string; refused: string | null; asked: string | null; icon: ReactNode }) {
  const [state, ask, asking] = useActionState<SignInFormState, FormData>(requestSignInLinkAction, { times: 0 });
  const [blurred, setBlurred] = useState<string | null>(null);
  // As the page opened: a right code clears the cookie, and this step has to stay until the browser has moved on.
  const [opened] = useState(asked);
  const address = state.asked === undefined ? opened : state.asked;
  const error = blurred ?? state.error;

  return (
    <>
      <div className="flex flex-col items-center gap-3 text-center">
        {icon}
        <p className="eyebrow">Christ Community Church</p>
        <h1 className="text-2xl">{address ? "We emailed you a code" : "Sign in to the staff portal"}</h1>
      </div>
      {/* One status line for both steps, so what changes is read out. */}
      <p role="status" aria-live="polite" className={address ? "text-base" : "sr-only"}>
        {!address ? "" : state.times > 1 ? `${state.message} Only the newest code works.` : (state.message ?? CHECK_EMAIL)}
      </p>
      {address ? (
        <>
          <CodeForm key={state.times} next={next} />
          <form action={ask} className="flex flex-col gap-1 text-center">
            <input type="hidden" name="email" value={address} />
            <input type="hidden" name="next" value={next} />
            <p className="text-sm break-words text-text-muted">Asked for {address}</p>
            <div className="flex flex-wrap justify-center gap-x-5">
              <button type="submit" disabled={asking} className={quiet}>
                {asking ? "Sending…" : "Send a new one"}
              </button>
              <button type="submit" name="different" value="1" disabled={asking} className={quiet}>
                Use a different email
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          {refused ? (
            <p role="alert" className="rounded-(--radius) border border-danger-solid bg-danger-bg px-4 py-3 text-base text-danger-text">
              {refused}
            </p>
          ) : (
            <p className="text-base">Enter your church email address and we will email you a code and a link to sign in.</p>
          )}
          <form action={ask} className="flex flex-col gap-4" noValidate>
            <input type="hidden" name="next" value={next} />
            <label htmlFor="email" className="eyebrow">
              Church email address
            </label>
            <EmailInput id="email" name="email" required onCheck={setBlurred} aria-describedby={error ? "email-error" : undefined} aria-invalid={error ? true : undefined} className={`${field} text-base`} />
            {error ? (
              <p id="email-error" className="text-sm font-semibold text-danger-text" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={asking} className={primary}>
              {asking ? "Sending…" : "Email me a sign-in link"}
            </button>
          </form>
        </>
      )}
    </>
  );
}

/** Six digits, however they are typed or pasted. The last one signs in by itself; the button is there for everyone else. */
function CodeForm({ next }: { next: string }) {
  const [state, check, checking] = useActionState<CodeFormState, FormData>(signInWithCodeAction, { tries: 0 });
  const [code, setCode] = useState("");
  const [answered, setAnswered] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const busy = checking || Boolean(state.go);

  // A refused code is cleared, ready for the next one.
  if (state.tries !== answered) {
    setAnswered(state.tries);
    if (state.error) setCode("");
  }
  useEffect(() => input.current?.focus(), [state.tries]);
  useEffect(() => {
    if (state.go) window.location.replace(state.go);
  }, [state.go]);

  const typed = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length < 6 || digits === code || busy) return;
    const data = new FormData();
    data.set("code", digits);
    data.set("next", next);
    startTransition(() => check(data));
  };

  return (
    <form action={check} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="code" className="eyebrow">
        6-digit code
      </label>
      <input
        ref={input}
        id="code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        readOnly={busy}
        onChange={(e) => typed(e.target.value)}
        aria-describedby={state.error ? "code-error" : undefined}
        aria-invalid={state.error ? true : undefined}
        className={`${field} text-center text-2xl font-semibold tracking-[0.3em] tabular-nums`}
      />
      {state.error && !checking ? (
        <p key={state.tries} id="code-error" className="text-sm font-semibold text-danger-text" role="alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
