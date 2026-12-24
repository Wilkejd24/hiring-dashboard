"use client";

import { useEffect } from "react";
import { usePageChange } from "@/app/ui/page-change";

/**
 * Story 19.12: a change of page that is taking a moment, said to a screen reader and marked on the content as busy.
 * The new page's own title is announced by Next when it arrives.
 */
export function PageChangeStatus() {
  const { waiting } = usePageChange();
  useEffect(() => {
    const main = document.querySelector("main");
    if (!waiting || !main) return;
    main.setAttribute("aria-busy", "true");
    return () => main.removeAttribute("aria-busy");
  }, [waiting]);
  return (
    <p aria-live="polite" className="sr-only" data-testid="page-change-status">
      {waiting ? "Loading the page" : ""}
    </p>
  );
}
