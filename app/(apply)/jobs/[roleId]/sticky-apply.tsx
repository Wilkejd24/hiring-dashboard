"use client";

import { useEffect, useState } from "react";
import { button } from "@/components/controls/styles";
import { ApplyLink } from "./apply-link";

/**
 * E11-REQ-09, story 15.1: below 760px a bar at the foot of the screen goes to
 * the application page. It hides while the "Apply for this job" link under the
 * title is in view.
 */
export function StickyApply({ roleId, topLinkId }: { roleId: string; topLinkId: string }) {
  const [topInView, setTopInView] = useState(true);

  useEffect(() => {
    const el = document.getElementById(topLinkId);
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setTopInView(Boolean(entry?.isIntersecting)), { threshold: 0.05 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [topLinkId]);

  return (
    <div
      role="region"
      aria-label="Apply for this job"
      className={`fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 py-3 shadow-pop min-[760px]:hidden ${topInView ? "hidden" : ""}`}
      data-testid="sticky-apply"
    >
      <ApplyLink roleId={roleId} className={`${button({ variant: "primary" })} min-h-12 w-full text-base`} />
    </div>
  );
}
