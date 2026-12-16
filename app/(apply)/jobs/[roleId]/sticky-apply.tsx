"use client";

import { useEffect, useState } from "react";
import { button } from "@/app/ui/styles";
import { ApplyLink } from "./apply-link";

/**
 * E11-REQ-09: below 760px a bar at the foot of the screen links to the form.
 * It shows only while both the in-page "Apply for this job" link and the form
 * are out of view. The form itself is untouched (Turnstile, honeypot, checks).
 */
export function StickyApply({ targetId, topLinkId }: { targetId: string; topLinkId: string }) {
  const [inView, setInView] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const ids = [targetId, topLinkId];
    const observer = new IntersectionObserver(
      (entries) => setInView((previous) => Object.fromEntries([...Object.entries(previous), ...entries.map((e) => [e.target.id, e.isIntersecting])])),
      { threshold: 0.05 },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [targetId, topLinkId]);

  const hidden = Boolean(inView[targetId] || inView[topLinkId]);
  return (
    <div
      role="region"
      aria-label="Apply for this job"
      className={`fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 py-3 shadow-pop min-[760px]:hidden ${hidden ? "hidden" : ""}`}
      data-testid="sticky-apply"
    >
      <ApplyLink targetId={targetId} className={`${button({ variant: "primary" })} min-h-12 w-full text-base`} />
    </div>
  );
}
