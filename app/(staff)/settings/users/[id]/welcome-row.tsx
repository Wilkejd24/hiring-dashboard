"use client";

import { useActionState } from "react";
import { button as buttonClass } from "@/components/controls/styles";
import type { WelcomeResult } from "@/data/access/welcome";
import { sendWelcomeAction } from "../welcome-actions";

const SAID: Record<WelcomeResult, string> = {
  sent: "The welcome email is on its way.",
  held: "It was sent less than a minute ago. Wait a minute, then send it again.",
  failed: "The welcome email could not be sent. Wait a minute, then try again.",
  refused: "It was not sent. You can't send it, or their access is off.",
};

/** Story 19.24: the "Welcome email" row of a person's page. `sent` is when it last went, already in words. */
export function WelcomeRow({ id, sent }: { id: string; sent: string | null }) {
  const [result, formAction, pending] = useActionState<WelcomeResult | null, FormData>(sendWelcomeAction, null);

  return (
    <form
      action={formAction}
      data-testid="welcome-row"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-(--radius-lg) border border-border bg-surface px-5 py-4 shadow-card max-[759px]:px-4"
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex min-w-0 flex-col">
        <h2 className="text-base font-semibold">Welcome email</h2>
        <p className="text-[13px] font-medium text-text-muted">{sent ? `Sent ${sent}` : "Not sent yet"}</p>
        <p role="status" className="text-sm">
          {result ? SAID[result] : ""}
        </p>
      </div>
      <button type="submit" disabled={pending} className={buttonClass({ variant: "secondary" })}>
        {pending ? "Sending…" : sent ? "Send again" : "Send it"}
      </button>
    </form>
  );
}
