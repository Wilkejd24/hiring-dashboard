"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Story 19.12: a new page starts at its top. Next.js moves there only when the new page's first element is off the
 * screen, and one that lies under the sticky top bar counts as on it, so a list left a little way down opened the item
 * with its title covered. An address with a `#place` goes to it, as before.
 *
 * Back and Forward return to where that address was left. The browser does this as the address changes, while the
 * page before is still on screen, so it falls short or is lost; it is done again once the page is there. Draws nothing.
 */
export function PageStartsAtTop() {
  const pathname = usePathname();
  const shown = useRef(pathname);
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
    if (shown.current === pathname) return;
    shown.current = pathname;
    const back = returned.current?.path === window.location.pathname ? returned.current : null;
    returned.current = null;
    if (!back && window.location.hash) return;
    const move = () => window.scrollTo({ top: back?.top ?? 0, behavior: "instant" });
    move();
    if (back) requestAnimationFrame(move);
  }, [pathname]);
  return null;
}
