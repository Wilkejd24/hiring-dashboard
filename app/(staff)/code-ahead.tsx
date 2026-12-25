"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Story 19.12: once a page is quiet, the script files of the pages its menu leads to are fetched, one at a time, so a
 * first visit does not wait for them. Only static files: no Worker run, nothing read, nothing logged, no page data.
 * Only for the pages this person's menu shows, never on data saver, and nothing on a timer.
 */
let list: Promise<Record<string, string[]>> | undefined;
const fetched = new Set<string>();
const STALE = "stale";

export function CodeAhead() {
  const pathname = usePathname();
  useEffect(() => {
    if (fetched.has(STALE) || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let left = false;
    const ahead = async () => {
      if (!navigator.onLine) return;
      list ??= fetch("/page-code.json").then((r) => (r.ok ? r.json() : {}));
      const pages = await list;
      const menu = [...document.querySelectorAll("[data-staff] nav a[href]")].map((a) => a.getAttribute("href")!);
      // What this page itself brought is in the browser already.
      for (const e of performance.getEntriesByType("resource")) fetched.add(new URL(e.name).pathname);
      for (const file of menu.flatMap((href) => pages[href] ?? [])) {
        if (left) return;
        if (fetched.has(file)) continue;
        fetched.add(file);
        const got = await fetch(file, { priority: "low" });
        // A list from before a new version names files that are gone: nothing more is fetched by it.
        if (!got.ok) return fetched.add(STALE).size;
        await got.arrayBuffer();
      }
    };
    const quiet = () => void ahead().catch(() => (list = undefined));
    // Safari has no idle callback.
    const idle = typeof requestIdleCallback === "function";
    let asked = 0;
    const ask = () => (asked = idle ? requestIdleCallback(quiet) : window.setTimeout(quiet, 1000));
    if (document.readyState === "complete") ask();
    else window.addEventListener("load", ask, { once: true });
    return () => {
      left = true;
      window.removeEventListener("load", ask);
      if (idle) cancelIdleCallback(asked);
      else clearTimeout(asked);
    };
  }, [pathname]);
  return null;
}
