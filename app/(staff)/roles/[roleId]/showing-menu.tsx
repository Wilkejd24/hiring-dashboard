"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export type ShowingOption = { key: string; label: string; count: number };

/**
 * Story 7.4 (E07-REQ-73): the one "Showing" menu. A details element of links,
 * which closes when one is chosen, on Escape and on a tap outside it.
 */
export function ShowingMenu({ options, current, hrefs }: { options: ShowingOption[]; current: string; hrefs: Record<string, string> }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const active = options.find((o) => o.key === current) ?? options[0];
  useEffect(() => {
    const close = (event: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Escape") return;
      if (event.type === "pointerdown" && el.contains(event.target as Node)) return;
      el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className="relative" data-testid="showing-menu">
      <summary className="cursor-pointer list-none rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal hover:bg-alabaster" data-testid="showing-summary">
        Showing: {active.label} <b className="tabular-nums">{active.count}</b> ▾
      </summary>
      <div className="absolute left-0 z-10 mt-1 flex min-w-56 flex-col rounded-md border border-alabaster bg-white py-1 shadow-md" role="group" aria-label="Show candidates">
        {options.map((o) => (
          <Link
            key={o.key}
            href={hrefs[o.key]}
            onClick={() => {
              if (ref.current) ref.current.open = false;
            }}
            aria-current={o.key === active.key ? "true" : undefined}
            className={`flex items-center justify-between gap-4 px-3 py-2 text-sm no-underline hover:bg-alabaster ${o.key === active.key ? "font-bold" : ""}`}
            data-testid="stage-chip"
          >
            {o.label}
            <b className="tabular-nums">{o.count}</b>
          </Link>
        ))}
      </div>
    </details>
  );
}
