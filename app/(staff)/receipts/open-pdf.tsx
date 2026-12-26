"use client";

import { button } from "@/components/controls/styles";
import { usePdfViewer } from "./finance/pdf-viewer";

/**
 * Opening a PDF never takes the place of the page (story 21.11). In a browser it gets a tab of its own. Opened from the
 * home screen the portal has no tabs and no browser bar to come back with, so there it opens over the page, with Close.
 */

const onHomeScreen = () => window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || ("standalone" in navigator && navigator.standalone === true);

/** For a PDF that has to be made ready first. `start` runs in the press itself: Safari blocks a tab opened any later. */
export function useOpenPdf() {
  const viewer = usePdfViewer();
  return {
    view: viewer.view,
    start(from: HTMLElement) {
      const tab = onHomeScreen() ? null : window.open("", "_blank");
      if (tab) {
        tab.opener = null;
        tab.document.title = "Making the PDF…";
        tab.document.body.textContent = "Making the PDF…";
        tab.document.body.style.cssText = "font:16px system-ui,sans-serif;padding:24px";
      }
      return {
        open: (href: string, title: string) => (tab ? tab.location.replace(new URL(href, window.location.href)) : viewer.show(href, title, from)),
        cancel: () => tab?.close(),
      };
    },
  };
}

export function PdfLink({ href, title, className = "", children = "Get the PDF" }: { href: string; title: string; className?: string; children?: React.ReactNode }) {
  const viewer = usePdfViewer();
  return (
    <>
      <a
        className={`${button({ variant: "secondary" })} ${className}`}
        href={href}
        target="_blank"
        rel="noopener"
        data-own-viewer
        onClick={(e) => {
          if (!onHomeScreen()) return;
          e.preventDefault();
          viewer.show(href, title, e.currentTarget);
        }}
      >
        {children}
      </a>
      {viewer.view}
    </>
  );
}
