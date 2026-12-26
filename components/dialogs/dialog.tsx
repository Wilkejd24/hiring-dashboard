"use client";

import { useEffect, useId, useRef } from "react";
import { openedDialog } from "@/components/unsaved-work/leaving";
import { DialogLeaves } from "@/components/motion/dialog-leaves";
import { holdUntilDrawn } from "@/components/motion/when-drawn";

// The modal dialog every form dialog is built on (EXPERIENCE.md: Component patterns).

/**
 * A centered modal dialog on the native <dialog>: traps focus, closes on Esc,
 * and returns focus to the control that opened it (Accessibility floor). Esc
 * asks first about unsaved work begun in it; `onClose` itself never does.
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
  const mayClose = useRef<() => boolean>(() => true);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      mayClose.current = openedDialog();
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
      delete dialog.dataset.again;
      dialog.style.transformOrigin = "";
    }
  }, [open, from]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      // Esc is taken here: a second one asked of the browser's own closing may shut the dialog without a question.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
        e.preventDefault();
        if (mayClose.current()) onClose();
      }}
      // Closed another way (a phone's back button, or Esc with nothing in it focused). A file box and a dialog inside report here too.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (mayClose.current()) onClose();
      }}
      onClose={(e) => {
        if (e.target !== e.currentTarget || !open || e.currentTarget.open) return;
        // It never left, so it doesn't come in again.
        e.currentTarget.dataset.again = "";
        e.currentTarget.showModal();
        if (mayClose.current()) onClose();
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
