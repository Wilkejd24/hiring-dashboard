"use client";

import { usePathname } from "next/navigation";
import { frameSection, sectionCss } from "./module-colors";
import { sectionOf } from "./nav-items";

/**
 * Story 19.5: the colors of the section being looked at. It is in the server's first HTML, so nothing flashes, and it
 * changes with the path. Leaving the staff pages removes it.
 */
export function SectionColors({ menu }: { menu: string[] }) {
  const section = sectionOf(usePathname());
  return <style data-testid="section-colors">{sectionCss(section, frameSection(section, menu))}</style>;
}
