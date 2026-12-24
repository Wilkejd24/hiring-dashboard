"use client";

import { useActionState } from "react";
import { button as buttonClass } from "@/app/ui/styles";
import type { WelcomeResult } from "@/src/access/welcome";
import { sendWelcomeAction } from "../welcome-actions";

const SAID: Record<WelcomeResult, string> = {
  sent: "The welcome email is on its way.",
  held: "It was sent less than a minute ago. Wait a minute, then send it again.",
  failed: "The welcome email could not be sent. Wait a minute, then try again.",
  refused: "It was not sent. You can't send it, or their access is off.",
};

/** Story 19.24: the "Welcome email" row of a person's details. `sent` is when it last went, already in words. */
export function WelcomeRow({ id, sent }: { id: string; sent: string | null }) {
  const [result, formAction, pending] = useActionState<WelcomeResult | null, FormData>(sendWelcomeAction, null);

  return (
    <>
      <dt className="eyebrow self-start pt-2.5">Welcome email</dt>
      <dd data-testid="welcome-row">
        <form action={formAction} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <input type="hidden" name="id" value={id} />
          <span>{sent ? `Sent ${sent}` : "Not sent yet"}</span>
          <button type="submit" disabled={pending} className={buttonClass({ variant: "secondary" })}>
            {pending ? "Sending…" : sent ? "Send again" : "Send it"}
          </button>
          <span role="status" aria-live="polite">
            {result ? SAID[result] : ""}
          </span>
        </form>
      </dd>
    </>
  );
}
