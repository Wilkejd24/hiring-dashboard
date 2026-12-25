"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/** How long Back keeps trying for the place, unless someone scrolls or presses. */
const RETURNING_MS = 1000;

/**
 * Story 19.12: a new page starts at its top. Next.js moves there only when the new page's first element is off the
 * screen, and one that lies under the sticky top bar counts as on it, so a list left a little way down opened the item
 * with its title covered. An address with a `#place` goes to it, as before.
 *
 * Back and Forward return to where that address was left. The browser does this as the address changes, while the
 * page before is still on screen, so it falls short or is lost; it is done again once the page is there. Draws nothing.
 *
 * Other words searched for are a new page too (story 19.27), though the address differs only after the `?`. Elsewhere
 * that part is a filter or a tab, and the page stays where it is.
 */
export function PageStartsAtTop() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const place = pathname === "/search" ? `${pathname}?${search}` : pathname;
  const shown = useRef(place);
  /** Where Back or Forward went and how far down it was left, until the page has changed. */
  const returned = useRef<{ path: string; top: number } | null>(null);
  useEffect(() => {
    const left = new Map<string, number>();
    const here = () => window.location.pathname + window.location.search;
    const scrolled = () => void left.set(here(), window.scrollY);
    // Read at once: the browser's own move, which would write over it, is heard of later.
    const back = () => void (returned.current = { path: window.location.pathname, top: left.get(here()) ?? 0 });
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("popstate", back);
    };
  }, []);
  useLayoutEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    const back = returned.current?.path === window.location.pathname ? returned.current : null;
    returned.current = null;
    if (!back && window.location.hash) return;
    const move = () => window.scrollTo({ top: back?.top ?? 0, behavior: "instant" });
    move();
    if (!back) return;
    // The address can change a moment before the page does, and the page before may be too short to go that far down.
    const until = performance.now() + RETURNING_MS;
    const stop = new AbortController();
    for (const own of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(own, () => stop.abort(), { once: true, passive: true, signal: stop.signal });
    const again = () => {
      if (stop.signal.aborted) return;
      move();
      if (Math.abs(window.scrollY - back.top) > 1 && performance.now() < until) requestAnimationFrame(again);
      else stop.abort();
    };
    requestAnimationFrame(again);
    return () => stop.abort();
  }, [place]);
  return null;
}
