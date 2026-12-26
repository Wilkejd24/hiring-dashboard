"use client";

// The buttons that send a fresh email when a failed one held a personal link and can't be resent.

import { useState, useTransition } from "react";
import { stepAction } from "../../../step-actions";
import { sendWelcomeAction } from "../../../onboarding-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";

/**
 * E07-REQ-41, 42: a message that held a personal link and was never confirmed is not resent. Its row says so and,
 * when the step it carried is known, offers a new step email (the existing send-again action for that step).
 */
export function NewStepEmail({ applicationId, stepId, firstName }: { applicationId: string; stepId: string; firstName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={secondaryButton}
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await stepAction("send", applicationId, stepId);
              if (result.ok) announceSaved(`Sent to ${firstName}.`);
              else setError(result.error.message);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        {pending ? "Sending…" : "Send a new step email"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

/**
 * E08-REQ-53: a failed welcome or welcome reminder held a personal link, so Try again is not possible; this sends a
 * new welcome from the failed row (a fresh link, the Welcome template), the same action as Send welcome.
 */
export function NewWelcomeEmail({ applicationId, firstName }: { applicationId: string; firstName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={secondaryButton}
        disabled={pending}
        data-testid="send-new-welcome"
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await sendWelcomeAction(applicationId);
              if (result?.ok) announceSaved(`Welcome sent to ${firstName}.`);
              else setError(result ? result.error.message : CONNECTION);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        {pending ? "Sending…" : "Send a new welcome"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}
