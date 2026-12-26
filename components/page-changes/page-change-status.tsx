"use client";

import { useEffect } from "react";
import { usePageChange } from "@/components/page-changes/page-change";

/**
 * Story 19.12: a change of page that is taking a moment, said to a screen reader and marked on the content as busy.
 * The new page's own title is announced by Next when it arrives.
 */
export function PageChangeStatus() {
  const { waiting, offline } = usePageChange();
  useEffect(() => {
    const main = document.querySelector("main");
    if (!waiting || !main) return;
    main.setAttribute("aria-busy", "true");
    return () => main.removeAttribute("aria-busy");
  }, [waiting]);
  return (
    <>
      <p aria-live="polite" className="sr-only" data-testid="page-change-status">
        {waiting ? "Loading the page" : ""}
      </p>
      {/* The box is always there, so that what appears in it is read out. */}
      <div aria-live="assertive" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+1rem)] z-40 flex justify-center px-4">
        {offline ? (
          <p data-testid="offline-notice" className="m-0 rounded-(--radius) bg-warning-bg px-4 py-3 text-sm font-semibold text-warning-text shadow-card">
            No connection. Try again when you’re back online.
          </p>
        ) : null}
      </div>
    </>
  );
}
