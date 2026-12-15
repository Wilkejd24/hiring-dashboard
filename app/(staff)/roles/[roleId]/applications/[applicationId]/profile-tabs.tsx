"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export type ProfileTab = "overview" | "application" | "activity";

/**
 * E07-REQ-20, 21, 26: Overview, Application and Activity. The tab is in the
 * address (?tab=) so reload and Back return to it. Below 760px the bar scrolls
 * sideways when it doesn't fit and keeps the selected tab in view.
 */
export function ProfileTabs({ selected, tabs }: { selected: ProfileTab; tabs: { id: ProfileTab; label: string }[] }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const box = bar.current;
    if (!el || !box) return;
    // Scroll only the tab bar sideways (scrollIntoView would also move the page).
    if (el.offsetLeft < box.scrollLeft) box.scrollLeft = el.offsetLeft;
    else if (el.offsetLeft + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = el.offsetLeft + el.offsetWidth - box.clientWidth;
  }, [selected]);
  return (
    <div ref={bar} role="tablist" aria-label="Candidate" className="flex gap-1 overflow-x-auto border-b border-alabaster" data-testid="profile-tabs">
      {tabs.map((t) => {
        const on = t.id === selected;
        return (
          <Link
            key={t.id}
            href={`?tab=${t.id}`}
            replace={false}
            scroll={false}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={on}
            aria-controls="profile-panel"
            className={`-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-base no-underline ${
              on ? "border-terracotta font-bold text-charcoal hover:bg-alabaster" : "border-transparent font-semibold text-[#5e5b58] hover:bg-alabaster"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
