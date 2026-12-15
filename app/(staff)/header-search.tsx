"use client";

import { useEffect, useRef, useState } from "react";

/**
 * E02-UX-90 and E07-REQ-96/98. From 760px the search box sits inline in the
 * header. Below that a search button opens a full-width field with focus; the
 * field's own Search key submits to /search.
 */
export function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Search candidates"
        aria-expanded={open}
        aria-controls="header-search-form"
        data-testid="header-search-button"
        onClick={() => setOpen((v) => !v)}
        className="ml-auto flex h-11 w-11 items-center justify-center rounded-md border border-alabaster text-lg hover:bg-alabaster min-[760px]:hidden"
      >
        <span aria-hidden="true">⌕</span>
      </button>
      <form
        id="header-search-form"
        role="search"
        action="/search"
        method="get"
        data-testid="header-search"
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            setOpen(false);
            button.current?.focus();
          }
        }}
        className={`${open ? "flex" : "hidden"} order-last w-full items-center gap-1.5 rounded-md border border-alabaster bg-porcelain px-2.5 py-2 min-[760px]:order-none min-[760px]:flex min-[760px]:w-auto min-[760px]:min-w-[280px] min-[760px]:py-1.5`}
      >
        <span aria-hidden="true" className="text-sm text-[#6d6a66]">
          ⌕
        </span>
        <input
          ref={input}
          type="search"
          name="q"
          enterKeyHint="search"
          aria-label="Search candidates"
          placeholder="Search candidates, notes, documents…"
          maxLength={200}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-base text-charcoal placeholder:text-[#6d6a66] min-[760px]:text-sm"
        />
      </form>
    </>
  );
}
