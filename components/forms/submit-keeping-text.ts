"use client";

import { startTransition, type FormEvent } from "react";

// Submitting a form so that what was typed stays when the answer is a refusal.

/**
 * Submits a form to an action without React's automatic form reset, so typed
 * text stays after a refusal (E02-UX-99).
 */
export function submitKeepingText(formAction: (formData: FormData) => void, before?: () => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    before?.();
    startTransition(() => formAction(formData));
  };
}
