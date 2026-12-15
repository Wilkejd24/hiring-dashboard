"use client";

import { startTransition, useEffect, useId, useRef, useState, type FormEvent } from "react";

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
/** Button looks, with their hover states (DESIGN.md "Interactive states"). `enabled:` keeps disabled buttons unchanged. */
export const primaryButton =
  "rounded-md border border-terracotta bg-terracotta px-4 py-2 text-sm font-bold text-white no-underline enabled:hover:border-terracotta-hover enabled:hover:bg-terracotta-hover disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline enabled:hover:bg-alabaster disabled:cursor-not-allowed disabled:opacity-50";
export const textButton =
  "rounded-md px-3 py-1.5 text-sm font-semibold text-charcoal underline underline-offset-4 enabled:hover:decoration-2 disabled:cursor-not-allowed";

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
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  testId?: string;
  /** A wider dialog for an editor with a side panel (the template editor). */
  wide?: boolean;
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
      className={`m-auto ${wide ? "w-[min(860px,calc(100%-2rem))]" : "w-[min(520px,calc(100%-2rem))]"} rounded-[10px] bg-white p-6 text-charcoal backdrop:bg-[rgba(48,47,46,0.55)]`}
    >
      {open ? (
        <>
          <h2 id={titleId} className="mb-2 text-xl">
            {title}
          </h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}

const SAVED_EVENT = "hiring:saved";

/** E02-UX-100a: shows the short saved message (any component; the page's SavedMessage displays it). */
export function announceSaved(message: string) {
  window.dispatchEvent(new CustomEvent<string>(SAVED_EVENT, { detail: message }));
}

/**
 * E02-UX-100a, Component patterns "Saved message": bottom-center, Charcoal,
 * white text, 4 seconds, announced politely. Mount once per page.
 */
export function SavedMessage() {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    const onSaved = (e: Event) => setMessage({ text: (e as CustomEvent<string>).detail, key: Date.now() });
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {message ? (
        <p key={message.key} className="rounded-md bg-charcoal px-4 py-2.5 text-sm font-semibold text-white shadow-lg" data-testid="saved-message">
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/**
 * E02-UX-56: while `dirty`, leaving the page asks "Discard your unsaved note?"
 * (the stage editor's pattern: beforeunload plus a capture-phase click guard
 * on in-page links).
 */
export function useUnsavedGuard(dirty: boolean, question: string) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = question;
    };
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link || e.defaultPrevented || (link as HTMLAnchorElement).target === "_blank") return;
      if (!window.confirm(question)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, question]);
}
