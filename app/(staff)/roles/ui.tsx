"use client";

import { startTransition, useEffect, useId, useRef, type FormEvent } from "react";

/** Shared form and dialog pieces for the hiring pages (EXPERIENCE.md: Component patterns). */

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

export const inputClass = "w-full rounded-md border border-[#cfc4ad] bg-white px-3 py-2 text-base text-charcoal";
export const primaryButton =
  "rounded-md border border-terracotta bg-terracotta px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal disabled:cursor-not-allowed disabled:opacity-50";
export const textButton = "rounded-md px-3 py-1.5 text-sm font-semibold text-charcoal underline underline-offset-4";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
      {message}
    </p>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm"
    >
      {children}
    </div>
  );
}

/**
 * A centered modal dialog on the native <dialog>: traps focus, closes on Esc,
 * and returns focus to the control that opened it (Accessibility floor).
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(520px,calc(100%-2rem))] rounded-[10px] bg-white p-6 text-charcoal backdrop:bg-[rgba(48,47,46,0.55)]"
    >
      {open ? (
        <>
          <h2 id={titleId} className="mb-2 text-2xl">
            {title}
          </h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
