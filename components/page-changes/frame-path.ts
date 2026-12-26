"use client";

import { usePathname } from "next/navigation";
import { useRef, type MouseEvent } from "react";
import { usePageChange } from "@/components/page-changes/page-change";
import { sectionOf } from "@/components/menu/nav-items";

/**
 * Story 19.12: whose frame is shown. A press on a link into another section changes the menu, the bars and their colors
 * at once; the page follows. Otherwise it is the page on screen's. Everything in the frame asks here, so no two of them
 * can disagree; `aria-current` and the page's own colors stay with the page.
 */
export function framePath(pathname: string, to: string | null): string {
  const asked = to?.split(/[?#]/)[0];
  return asked?.startsWith("/") && sectionOf(asked) !== sectionOf(pathname) ? asked : pathname;
}

export function useFramePath(): string {
  const pathname = usePathname();
  return framePath(pathname, usePageChange().to);
}

/** A second tap this soon in the same place belongs to the first. */
const DOUBLE_TAP_MS = 500;

/**
 * For a menu's `onClickCapture`. A press changes what is under the finger or the pointer: a second one in the same place,
 * meant for the first, opens nothing else. The same link again is let through, and so is a press
 * after the menu was scrolled: that one is aimed anew.
 */
export function useOnePress() {
  const last = useRef({ at: -Infinity, x: 0, y: 0, to: "", top: 0 });
  return (event: MouseEvent) => {
    // A key press has no place, and is meant.
    if (event.detail === 0) return;
    const { at, x, y, to, top } = last.current;
    const link = (event.target as Element).closest("a")?.getAttribute("href") ?? "";
    // The sidebar's list is what scrolls.
    const scrolled = event.currentTarget.parentElement?.scrollTop ?? 0;
    if (link !== to && scrolled === top && event.timeStamp - at < DOUBLE_TAP_MS && Math.hypot(event.clientX - x, event.clientY - y) < 24) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    last.current = { at: event.timeStamp, x: event.clientX, y: event.clientY, to: link, top: scrolled };
  };
}
