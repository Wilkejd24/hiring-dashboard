"use client";

import { usePathname } from "next/navigation";
import { usePageChange } from "@/app/ui/page-change";
import { sectionOf } from "./nav-items";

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
