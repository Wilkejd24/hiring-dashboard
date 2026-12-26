"use client";

// The short confirmation with Undo shown after a stage change.

import { useEffect, useRef } from "react";
import { textButton } from "@/components/controls/styles";
import type { StageChanges } from "./use-stage-changes";

/** The short confirmation with Undo. The live region stays mounted so it is announced. */
export function StageNotice({ changes, floating = false }: { changes: StageChanges; floating?: boolean }) {
  const { notice, pending } = changes;
  const undo = useRef<HTMLButtonElement>(null);
  // The control that was used may be gone (a removed column): don't leave focus on the page.
  useEffect(() => {
    if (notice && document.activeElement === document.body) undo.current?.focus({ preventScroll: true });
  }, [notice]);
  return (
    <div
      role="status"
      className={floating ? "pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4" : "flex"}
      style={floating ? { bottom: "calc(1.5rem + var(--tabbar-h))" } : undefined}
    >
      {notice ? (
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-(--radius-lg) border border-border bg-surface py-1.5 pr-1.5 pl-4 text-sm shadow-pop" data-testid="stage-notice">
          <span className="mr-1">{notice.text}</span>
          {notice.undo ? (
            <button ref={undo} type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={changes.undo}>
              Undo
            </button>
          ) : null}
          <button type="button" className={`${textButton} min-h-11 font-normal`} onClick={changes.clear}>
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
