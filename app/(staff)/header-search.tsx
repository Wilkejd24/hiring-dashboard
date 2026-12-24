"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "@/app/ui/icons";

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

  // E10-REQ-0202: "/" focuses the search field on a laptop, unless typing somewhere else.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!input.current || input.current.offsetParent === null) return;
      e.preventDefault();
      input.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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
        className="flex size-11 shrink-0 items-center justify-center rounded-(--radius) text-(--frame-text) hover:bg-(--frame-hover) focus-visible:outline-(--frame-focus) min-[760px]:hidden"
      >
        <Search size={18} />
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
        className={`${open ? "flex" : "hidden"} order-last mb-2 w-full items-center gap-2 rounded-(--radius) border border-border bg-surface px-3 py-2 min-[760px]:order-none min-[760px]:mb-0 min-[760px]:flex min-[760px]:h-9 min-[760px]:w-[420px] min-[760px]:max-w-full min-[760px]:py-0`}
      >
        <Search size={16} className="shrink-0 text-text-faint" />
        <input
          ref={input}
          type="search"
          name="q"
          enterKeyHint="search"
          aria-label="Search candidates"
          placeholder="Search candidates, notes, documents…"
          maxLength={200}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-base text-text placeholder:text-text-muted min-[760px]:text-sm"
        />
        <kbd aria-hidden="true" className="hidden rounded-sm border border-border px-1.5 font-sans text-xs font-semibold text-text-muted min-[760px]:inline">
          /
        </kbd>
      </form>
    </>
  );
}
