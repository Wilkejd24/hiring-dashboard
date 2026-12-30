"use client";

// What every onboarding dialog shares: running its action, its error and its two buttons.

import { useState, useTransition } from "react";
import type { FormState } from "../../../data/access/hiring-action-guard";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type Errors = { message: string; fields: Record<string, string> } | null;

/** Runs one action, keeps the dialog's text on a failure, and closes on success. */
export function useSubmit(done: string, onClose: () => void) {
  const [error, setError] = useState<Errors>(null);
  const [pending, start] = useTransition();
  const run = (call: () => Promise<FormState>) => {
    setError(null);
    start(async () => {
      let result: FormState;
      try {
        result = await call();
      } catch {
        setError({ message: COULD_NOT_SAVE, fields: {} });
        return;
      }
      if (result?.ok) {
        announceSaved(done);
        onClose();
      } else if (result) setError({ message: result.error.message, fields: result.error.fields ?? {} });
    });
  };
  return { error, pending, run, fields: error?.fields ?? {} };
}

export function FormError({ error }: { error: Errors }) {
  return error && Object.keys(error.fields).length === 0 ? (
    <div className="mt-3">
      <ErrorBox>{error.message}</ErrorBox>
    </div>
  ) : null;
}

export function Actions({ onClose, pending, verb, disabled = false }: { onClose: () => void; pending: boolean; verb: string; disabled?: boolean }) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" className={textButton} disabled={pending} onClick={onClose}>
        Cancel
      </button>
      <button type="submit" className={primaryButton} disabled={pending || disabled}>
        {pending ? `${verb}…` : verb}
      </button>
    </div>
  );
}
