"use client";

import { useEffect, useState } from "react";

/**
 * E07-REQ-108: below 760px a fixed Apply button at the bottom scrolls to the
 * form and puts the cursor in its first field; it hides once the form is in
 * view. The form itself is untouched (Turnstile, honeypot and server checks).
 */
export function StickyApply({ targetId }: { targetId: string }) {
  const [formInView, setFormInView] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setFormInView(entry?.isIntersecting ?? false), { threshold: 0.05 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 py-3 shadow-pop min-[760px]:hidden ${formInView ? "hidden" : ""}`}
      data-testid="sticky-apply"
    >
      <button
        type="button"
        onClick={() => {
          const target = document.getElementById(targetId);
          if (!target) return;
          target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
          target.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea, select")?.focus({ preventScroll: true });
        }}
        className="flex min-h-12 w-full items-center justify-center rounded-(--radius) border border-accent bg-accent px-5 text-base font-semibold text-white hover:border-accent-hover hover:bg-accent-hover"
      >
        Apply
      </button>
    </div>
  );
}
