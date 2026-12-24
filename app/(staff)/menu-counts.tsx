"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { countText, type MenuCounts } from "./menu-count";
import { menuReading } from "./menu-reading";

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

const reading = menuReading(async () => {
  publish(
    await fetch("/api/menu-counts", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as MenuCounts) : NONE))
      .catch(() => NONE),
  );
});

/** For an action that does not redraw the page: ask for the numbers again. */
export const menuCountsChanged = () => void reading.now();

/**
 * Story 19.8: asks for all the menu's numbers in one request once the first page is up and the browser is idle, again
 * after an action, and otherwise only when they are more than a minute old, on moving between pages or looking at the
 * tab again. Never on a timer: nothing may keep the database awake. `drawn` is a new object each time the server draws
 * the layout, which is what an action's refresh does. If the read fails, there are no numbers. Draws nothing.
 */
export function MenuCountsReader({ drawn }: { drawn: object }) {
  const pathname = usePathname();
  const seen = useRef(drawn);
  useEffect(() => {
    const first = () => void reading.first();
    // Safari has no requestIdleCallback.
    const idle = "requestIdleCallback" in window ? window.requestIdleCallback(first, { timeout: 3000 }) : null;
    const soon = idle === null ? setTimeout(first, 300) : null;
    const looked = () => {
      if (document.visibilityState === "visible") void reading.ifOld();
    };
    document.addEventListener("visibilitychange", looked);
    return () => {
      if (idle !== null) window.cancelIdleCallback(idle);
      if (soon !== null) clearTimeout(soon);
      document.removeEventListener("visibilitychange", looked);
    };
  }, []);
  useEffect(() => {
    if (seen.current === drawn) return;
    seen.current = drawn;
    void reading.now();
  }, [drawn]);
  useEffect(() => {
    void reading.ifOld();
  }, [pathname]);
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
