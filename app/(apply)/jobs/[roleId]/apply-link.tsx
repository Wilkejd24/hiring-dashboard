"use client";

import type { MouseEvent } from "react";

/** The form's first control a person can type into. */
export function firstField(target: HTMLElement): HTMLElement | null {
  return target.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea, select");
}

/**
 * E11-REQ-09: "Apply for this job". A plain link to the form, so it works with
 * no JavaScript. With JavaScript it scrolls (instantly under reduced motion)
 * and puts the cursor in the form's first field.
 */
export function ApplyLink({ targetId, className, id }: { targetId: string; className: string; id?: string }) {
  function jump(event: MouseEvent<HTMLAnchorElement>) {
    const target = document.getElementById(targetId);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", `#${targetId}`);
    firstField(target)?.focus({ preventScroll: true });
  }
  return (
    <a id={id} href={`#${targetId}`} onClick={jump} className={className}>
      Apply for this job
    </a>
  );
}
