"use client";

import { usePathname } from "next/navigation";
import { useEffect, useReducer, useSyncExternalStore } from "react";
import { countText, type MenuCounts } from "./menu-count";

/**
 * A small store of its own, not a context around the page: only the two menus read it, so numbers arriving never
 * disturb a page that is still streaming in.
 */
const NONE: MenuCounts = {};
let latest = NONE;
const readers = new Set<() => void>();
function subscribe(reader: () => void) {
  readers.add(reader);
  return () => void readers.delete(reader);
}
function publish(found: MenuCounts) {
  if (JSON.stringify(found) === JSON.stringify(latest)) return;
  latest = found;
  for (const reader of readers) reader();
}
export const useMenuCounts = () => useSyncExternalStore(subscribe, () => latest, () => NONE);

const CHANGED = "menu-counts-changed";
/** For an action that does not redraw the page: ask for the numbers again. */
export const menuCountsChanged = () => window.dispatchEvent(new Event(CHANGED));

/**
 * Story 19.8: asks for the menu's numbers in one request after the page has painted, and again on moving between
 * pages, after an action and when the tab is looked at again. Never on a timer: nothing may keep the database awake.
 * `drawn` is a new object each time the server draws the layout, which is what an action's refresh does. If the read
 * fails, there are no numbers. Draws nothing.
 */
export function MenuCountsReader({ drawn }: { drawn: object }) {
  const pathname = usePathname();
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
      .then(async (response) => (response.ok ? ((await response.json()) as MenuCounts) : NONE))
      .catch(() => NONE)
      .then((found) => {
        if (!stale.signal.aborted) publish(found);
      });
    return () => stale.abort();
  }, [pathname, drawn, asked]);
  return null;
}

/**
 * The number itself. The entry's own label says it in words, so this is not read out. It is drawn from `data-count`,
 * so a link's text stays its name alone.
 */
export function CountBadge({ count, className }: { count: number; className: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="menu-count"
      data-count={countText(count)}
      className={`h-5 min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums before:content-[attr(data-count)] ${className}`}
    />
  );
}
