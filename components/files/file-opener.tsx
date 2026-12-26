"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { sideOf } from "@/data/http/staff-host";
import { mayLeave } from "@/components/unsaved-work/leaving";

const FileSheet = dynamic(() => import("./file-sheet"), { ssr: false });

/** Routes that answer a file, not a page. A link with `download` is one too. */
const FILE_ROUTE = /^\/(files\/|records\/export\/|receipts\/export|receipts\/finance\/export|receipts\/mileage\/report|receipts\/(finance\/)?files\/|settings\/onboarding\/files\/|communications\/requests\/(files\/|[^/]+\/files$))/;

/** Opened from its icon: no browser bar, so no Back and no way out of a file shown in its place. */
export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** What a pressed link would do that the portal's own window must not: null when it can be left alone. */
export function linkKind(href: string, here: string, { download, target }: { download: boolean; target: string }): "file" | "page" | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  // Another site (and a job page, on its own address) opens over the app with the phone's own Done button.
  if (url.origin !== here) return null;
  if (url.protocol === "blob:" || download || FILE_ROUTE.test(url.pathname)) return "file";
  return target === "_blank" && sideOf(url.pathname) === "staff" ? "page" : null;
}

/**
 * Story 19.21: the one place that keeps files from trapping someone in the full-screen app. There, a link to a file
 * opens a sheet over the page, with Close and the phone's own Save or share; a staff page meant for a new tab opens in
 * place, where the bar has Back. In a browser this does nothing.
 */
export function FileOpener() {
  const [file, setFile] = useState<{ response: Promise<Response>; name: string; key: number } | null>(null);
  /** What was pressed, while the sheet is open. */
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isStandalone()) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      // The sheet's own saving link is the way out, and a PDF that brings its own viewer (`receipts/open-pdf.tsx`) has one.
      if (!a || a.dataset.saves !== undefined || a.dataset.ownViewer !== undefined) return;
      const kind = linkKind(a.href, window.location.origin, { download: a.hasAttribute("download"), target: a.target });
      if (!kind) return;
      e.preventDefault();
      if (kind === "page") return mayLeave() ? window.location.assign(a.href) : undefined;
      // Asked for at once: a link made for this press may stop working right after it.
      const response = fetch(a.href);
      response.catch(() => {});
      // A step in the history, so the phone's back gesture closes the sheet and stays on the page.
      window.history.pushState({ fileSheet: true }, "");
      opener.current = a;
      setFile({ response, name: a.download, key: Date.now() });
    };
    const onPop = (e: PopStateEvent) => {
      const from = opener.current;
      if (!from) return;
      // Only the sheet closes. A viewer under it listens too, but later: listeners on `window` run in the order they came.
      e.stopImmediatePropagation();
      opener.current = null;
      setFile(null);
      if (from.isConnected) from.focus({ preventScroll: true });
    };
    window.addEventListener("popstate", onPop);
    // Before the page's own handlers, so a client-side link does not go there first.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  return file ? <FileSheet key={file.key} response={file.response} name={file.name} onClose={() => window.history.back()} /> : null;
}
