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

/** What the last read found, and Today's number where the page on screen has worked it out itself. */
let fetched = NONE;
let handed: number | null = null;
/** The last read failed: there are no numbers, whatever a page hands over. */
let failed = false;
function merged() {
  if (failed || handed === null) return publish(failed ? NONE : fetched);
  const { today: _, ...rest } = fetched;
  publish(handed > 0 ? { ...rest, today: handed } : rest);
}

/** Home and Today draw from the read Today's number is counted from (tests/integration/menu-today-count.test.ts). */
const PAGES_WITH_TODAY = new Set(["/", "/today"]);

const reading = menuReading(async (first) => {
  // As a page loads on Home or Today, its own number is on the way: it is not counted twice.
  const have = first && PAGES_WITH_TODAY.has(window.location.pathname);
  const found = await fetch(have ? "/api/menu-counts?have=today" : "/api/menu-counts", { credentials: "same-origin", cache: "no-store" })
    .then(async (response) => (response.ok ? ((await response.json()) as MenuCounts) : null))
    .catch(() => null);
  if (!have) handed = null;
  failed = !found;
  fetched = found ?? NONE;
  merged();
});

/** One server drawing hands its number over once: a page brought back from the router's memory has an old one. */
const taken = new WeakSet<object>();

/** Today's number, from a page that has just worked it out. `drawn` is new with each server drawing. Draws nothing. */
export function TodayNumber({ count, drawn }: { count: number; drawn: object }) {
  useEffect(() => {
    if (taken.has(drawn)) return;
    taken.add(drawn);
    handed = count;
    merged();
  }, [count, drawn]);
  return null;
}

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
