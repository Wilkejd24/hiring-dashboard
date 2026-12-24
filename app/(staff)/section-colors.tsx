"use client";

import { usePathname } from "next/navigation";
import type { Appearance } from "@/src/core/appearance";
import { useAppearance } from "./appearance";
import { darkCss, darkModule } from "./dark-colors";
import { frameSection, sectionCss } from "./module-colors";
import { sectionOf } from "./nav-items";

/**
 * Story 19.5: the colors of the section being looked at. It is in the server's first HTML, so nothing flashes, and it
 * changes with the path. Leaving the staff pages removes it. Story 19.11: the dark versions come with it, by the choice
 * in the cookie, and the browser is told which of the two the page supports.
 */
export function SectionColors({ menu, appearance: fromServer }: { menu: string[]; appearance: Appearance }) {
  const section = sectionOf(usePathname());
  const frame = frameSection(section, menu);
  const appearance = useAppearance(fromServer);
  return (
    <>
      <meta name="color-scheme" content={appearance === "device" ? "light dark" : appearance} />
      {/* The browser's own bar takes the frame's color in dark; in light it stays as it was. */}
      {appearance === "light" ? null : <meta name="theme-color" content={darkModule(frame).fill} media={appearance === "device" ? "(prefers-color-scheme: dark)" : undefined} />}
      <style data-testid="section-colors">{sectionCss(section, frame) + darkCss(appearance, section, frame)}</style>
    </>
  );
}
