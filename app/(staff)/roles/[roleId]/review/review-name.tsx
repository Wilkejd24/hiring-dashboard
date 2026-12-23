"use client";

import { useEffect, useRef } from "react";

/**
 * Story 18.2: each person starts at the top of the page (under the sticky search bar a scrolled page would hide the
 * name), with focus on their name so the keyboard and screen readers begin there. Keyed by the person.
 */
export function ReviewName({ name }: { name: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1} className="m-0 break-words outline-none" data-testid="review-name">
      {name}
    </h1>
  );
}
