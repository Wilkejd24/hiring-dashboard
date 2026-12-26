"use client";

import Link from "@/components/controls/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export type ProfileTab = "overview" | "application" | "activity";

/**
 * E07-REQ-20, 21, 26: Overview, Application and Activity. The tab is in the
 * address (?tab=) so reload and Back return to it. Below 760px the bar scrolls
 * sideways when it doesn't fit and keeps the selected tab in view.
 */
export function ProfileTabs({ selected, tabs }: { selected: ProfileTab; tabs: { id: ProfileTab; label: string }[] }) {
  const bar = useRef<HTMLDivElement>(null);
  const params = useSearchParams();
  // Story 20: the list the user came from (chip, sort, dir) rides along; one-time params (open, edit, notice, tab) do not.
  const hrefFor = (id: ProfileTab) => {
    const q = new URLSearchParams();
    for (const key of ["chip", "sort", "dir"]) {
      const v = params.get(key);
      if (v) q.set(key, v);
    }
    q.set("tab", id);
    return `?${q.toString()}`;
  };
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const box = bar.current;
    if (!el || !box) return;
    // Scroll only the tab bar sideways (scrollIntoView would also move the page).
    if (el.offsetLeft < box.scrollLeft) box.scrollLeft = el.offsetLeft;
    else if (el.offsetLeft + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = el.offsetLeft + el.offsetWidth - box.clientWidth;
  }, [selected]);
  return (
    <div ref={bar} role="tablist" aria-label="Candidate" className="flex gap-1 overflow-x-auto border-b border-border" data-testid="profile-tabs">
      {tabs.map((t) => {
        const on = t.id === selected;
        return (
          <Link
            key={t.id}
            href={hrefFor(t.id)}
            replace={false}
            scroll={false}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={on}
            aria-controls="profile-panel"
            className={`-mb-px inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-4 text-sm font-semibold no-underline hover:no-underline ${
              on ? "border-brand text-text hover:bg-surface-subtle" : "border-transparent text-text-muted hover:text-text"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
