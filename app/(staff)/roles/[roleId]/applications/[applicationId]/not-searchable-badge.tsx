"use client";

// The "Not searchable" label on a document whose text couldn't be read.

import { useId, useState } from "react";

const NOT_SEARCHABLE_TIP = "We couldn't read text in this file, so search won't find words in it.";

/** E02-UX-39, 39a: the badge, with its explanation on hover, keyboard focus and tap. */
export function NotSearchableBadge() {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <span className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="inline-block rounded-full border border-charcoal px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-charcoal enabled:hover:bg-alabaster"
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        data-testid="not-searchable"
      >
        Not searchable
      </button>
      {open ? (
        <span
          id={tipId}
          role="tooltip"
          className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md bg-charcoal px-3 py-2 text-[13px] font-semibold text-white shadow-lg"
        >
          {NOT_SEARCHABLE_TIP}
        </span>
      ) : null}
    </span>
  );
}
