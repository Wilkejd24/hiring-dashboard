"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from "react";
import { countText, type MenuCounts } from "./menu-count";

const Counts = createContext<MenuCounts>({});
export const useMenuCounts = () => useContext(Counts);

const CHANGED = "menu-counts-changed";
/** For an action that does not redraw the page: ask for the numbers again. */
export const menuCountsChanged = () => window.dispatchEvent(new Event(CHANGED));

/**
 * Story 19.8: the menu's numbers, asked for in one request after the page has painted, and again on moving between
 * pages, after an action and when the tab is looked at again. Never on a timer: nothing may keep the database awake.
 * `drawn` is a new object each time the server draws the layout, which is what an action's refresh does. If the read
 * fails, there are no numbers.
 */
export function MenuCountsProvider({ drawn, children }: { drawn: object; children: ReactNode }) {
  const pathname = usePathname();
  const [counts, setCounts] = useState<MenuCounts>({});
  const [asked, askAgain] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const looked = () => {
      if (document.visibilityState === "visible") askAgain();
    };
    document.addEventListener("visibilitychange", looked);
    window.addEventListener(CHANGED, askAgain);
    return () => {
      document.removeEventListener("visibilitychange", looked);
      window.removeEventListener(CHANGED, askAgain);
    };
  }, []);
  useEffect(() => {
    const stale = new AbortController();
    void fetch("/api/menu-counts", { credentials: "same-origin", cache: "no-store", signal: stale.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as MenuCounts) : {}))
      .catch(() => ({}))
      .then((found) => {
        if (!stale.signal.aborted) setCounts(found);
      });
    return () => stale.abort();
  }, [pathname, drawn, asked]);
  return <Counts.Provider value={counts}>{children}</Counts.Provider>;
}

/** The number itself. The entry's own label says it in words, so this is not read out. */
export function CountBadge({ count, className }: { count: number; className: string }) {
  if (count <= 0) return null;
  return (
    <span aria-hidden="true" data-testid="menu-count" className={`h-5 min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums ${className}`}>
      {countText(count)}
    </span>
  );
}
