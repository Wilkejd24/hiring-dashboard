/** The frame of what opens over the Finance page: how it opens, closes and goes back. */

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { button } from "@/components/controls/styles";

/**
 * Opening adds a step to the browser's history, so the phone's back gesture closes the viewer and stays on the page.
 * Every way of closing goes back over that step. Focus returns to what was pressed.
 */
export function useViewer() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const closing = useRef(false);
  const changed = useRef(false);
  const goTo = useRef("");

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      setOpen(false);
      // The page under the viewer is gone: now that we are back on its own history step, put the next page there.
      if (goTo.current) router.replace(goTo.current);
      // Going back shows the page as it was before opening: ask again if something was changed since.
      if (changed.current || goTo.current) router.refresh();
      changed.current = false;
      goTo.current = "";
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open, router]);

  useEffect(() => {
    if (open || !opener.current) return;
    const row = opener.current;
    opener.current = null;
    const toHeading = () => document.getElementById("receipts-heading")?.focus({ preventScroll: true });
    if (!row.isConnected) return toHeading();
    row.focus({ preventScroll: true });
    // The page may still be asked for again, and take the row away after it has had the focus.
    const gone = new MutationObserver(() => {
      if (row.isConnected) return;
      gone.disconnect();
      // Not if the person has moved on to something else.
      if (document.activeElement === document.body) toHeading();
    });
    gone.observe(document.body, { childList: true, subtree: true });
    return () => gone.disconnect();
  }, [open]);

  return {
    open,
    show(from: HTMLElement) {
      opener.current = from;
      closing.current = false;
      window.history.pushState({ receiptViewer: true }, "");
      setOpen(true);
    },
    close() {
      if (closing.current) return;
      closing.current = true;
      window.history.back();
    },
    markChanged() {
      changed.current = true;
    },
    /** Closes and replaces the page, so that Back never returns to it. */
    leaveFor(to: string) {
      goTo.current = to;
      this.close();
    },
  };
}

export function Shell({ title, onClose, actions, footer, onKeyDown, children }: { title: string; onClose: () => void; actions?: ReactNode; footer?: ReactNode; onKeyDown?: (e: KeyboardEvent<HTMLDialogElement>) => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid="receipt-viewer"
      // A dialog inside this one (zoom, send back) reports its own closing here too: only ours counts.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={onKeyDown}
      className="m-auto h-dvh max-h-dvh w-screen max-w-full overflow-hidden bg-surface p-0 text-text shadow-pop backdrop:bg-backdrop-pages min-[760px]:h-[calc(100dvh-3rem)] min-[760px]:w-[min(1120px,calc(100%-3rem))] min-[760px]:rounded-(--radius-lg)"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-divider px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <h2 id={titleId} aria-live="polite" className="min-w-0 flex-1 truncate">
            {title}
          </h2>
          {actions}
          <button type="button" className={button({ variant: "secondary" })} onClick={onClose}>
            Close
          </button>
        </header>
        {children}
        {footer ? <footer className="border-t border-divider px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
