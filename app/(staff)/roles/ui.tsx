"use client";

import { startTransition, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { TriangleAlert } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, input } from "@/app/ui/styles";
import { leavingOnPurpose } from "../kept-changes";
import { askBeforeLeaving } from "../leaving";
import { DialogLeaves } from "../motion";
import { holdUntilDrawn } from "../when-drawn";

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

/** Looks come from `app/ui/styles.ts` (DESIGN.md "Components"); these names stay for the ~45 files that use them. */
export const inputClass = input;
export const primaryButton = button({ variant: "primary" });
export const secondaryButton = button({ variant: "secondary" });
export const textButton =
  "rounded-(--radius) px-3 py-1.5 text-sm font-semibold text-text underline underline-offset-4 enabled:hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1.5 text-[13px] font-semibold text-danger-text">
      <TriangleAlert size={14} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-(--radius-lg) border border-danger-text/20 bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
    >
      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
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
  icon,
  from,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  testId?: string;
  /** A wider dialog for an editor with a side panel (the template editor). */
  wide?: boolean;
  /** Above the title. */
  icon?: React.ReactNode;
  /** The button it came from: on a phone the sheet comes up from it and goes back to it (stories 19.27, 19.30). */
  from?: React.RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      holdUntilDrawn(dialog);
      dialog.showModal();
      const button = innerWidth < 760 && from?.current?.getBoundingClientRect();
      if (button) {
        dialog.dataset.from = "";
        // The sheet stands on the lower edge of the window, as wide as it.
        dialog.style.transformOrigin = `${button.left + button.width / 2}px ${button.top + button.height / 2 - innerHeight + dialog.offsetHeight}px`;
      }
    }
    if (!open && dialog.open) {
      dialog.close();
      delete dialog.dataset.from;
      dialog.style.transformOrigin = "";
    }
  }, [open, from]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`ui-dialog m-auto ${wide ? "w-[min(860px,calc(100%-2rem))]" : "w-[min(520px,calc(100%-2rem))]"} rounded-(--radius-lg) bg-surface p-6 text-text shadow-pop backdrop:bg-backdrop max-[759px]:mx-0 max-[759px]:mb-0 max-[759px]:mt-auto max-[759px]:w-full max-[759px]:max-w-full max-[759px]:rounded-b-none max-[759px]:pb-[max(1.5rem,env(safe-area-inset-bottom))]`}
    >
      {open ? (
        <>
          <DialogLeaves />
          {icon}
          <h2 id={titleId} className="mb-2">
            {title}
          </h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}

const SAVED_EVENT = "hiring:saved";

/** An optional next step offered in the saved message. */
export type SavedAction = { href: string; label: string };

/** E02-UX-100a: shows the short saved message (any component; the page's SavedMessage displays it). */
export function announceSaved(message: string, action?: SavedAction) {
  window.dispatchEvent(new CustomEvent<{ text: string; action?: SavedAction }>(SAVED_EVENT, { detail: { text: message, action } }));
}

/**
 * E02-UX-100a, Component patterns "Saved message": bottom-center, Charcoal,
 * white text, 4 seconds (12 with a next step to press), announced politely.
 * Mount once per page.
 */
export function SavedMessage() {
  const [message, setMessage] = useState<{ text: string; action?: SavedAction; key: number } | null>(null);
  useEffect(() => {
    const onSaved = (e: Event) => setMessage({ ...(e as CustomEvent<{ text: string; action?: SavedAction }>).detail, key: Date.now() });
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), message.action ? 12_000 : 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: "calc(1.5rem + var(--tabbar-h))" }}>
      {message ? (
        <p key={message.key} className="ui-toast flex flex-wrap items-center justify-center gap-x-3 rounded-(--radius) bg-inverse px-4 py-2.5 text-sm font-semibold text-on-inverse shadow-pop" data-testid="saved-message">
          {message.text}
          {message.action ? (
            <Link href={message.action.href} className="pointer-events-auto inline-flex items-center text-on-inverse underline underline-offset-4 max-[759px]:min-h-11">
              {message.action.label}
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/**
 * E02-UX-56: while `dirty`, leaving the page asks "Discard your unsaved note?"
 * (beforeunload plus a capture-phase click guard on in-page links; code that
 * changes the page asks through `mayLeave` in leaving.ts).
 */
export function useUnsavedGuard(dirty: boolean, question: string) {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      // Reload after a failed save: the changes are kept on this device.
      if (leavingOnPurpose()) return;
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
    const takeBack = askBeforeLeaving(question);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      takeBack();
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, question]);
}
