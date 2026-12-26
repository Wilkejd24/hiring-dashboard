"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import type { Appearance } from "@/data/core/appearance";
import { useAppearance } from "./appearance";
import { DARK_COMMON, darkCss, darkModule } from "./dark-colors";
import { useFramePath } from "@/components/page-changes/frame-path";
import { previewed, subscribePreview } from "@/components/page-changes/held-store";
import { frameSection, PORTAL_GROUND, SECTION_COLORS, sectionCss } from "./module-colors";
import { isPractice, sectionOf } from "@/components/menu/nav-items";

/**
 * Story 19.5: the colors of the section being looked at. It is in the server's first HTML, so nothing flashes, and it
 * changes with the path. Leaving the staff pages removes it. Story 19.11: the dark versions come with it, by the choice
 * in the cookie, and the browser is told which of the two the page supports.
 */
export function SectionColors({ menu, appearance: fromServer }: { menu: string[]; appearance: Appearance }) {
  const path = usePathname();
  // Story 19.12: the frame takes the new section's colors at the press; the page keeps its own until it changes.
  // While a picture of the page pressed for is up, the page's colors are that page's.
  const pathname = useSyncExternalStore(subscribePreview, previewed, () => null) ?? path;
  const section = sectionOf(pathname);
  const framed = useFramePath();
  const practice = isPractice(framed);
  const frame = frameSection(sectionOf(framed), menu);
  const appearance = useAppearance(fromServer);
  return (
    <>
      <meta name="color-scheme" content={appearance === "device" ? "light dark" : appearance} />
      {/* The browser's own bar takes the frame's color in dark; in light it stays as it was. Opened from its icon (story
          19.21) there is only the phone's status bar, and that follows the bar under it in light too. */}
      {appearance === "light" ? null : <meta name="theme-color" content={practice ? DARK_COMMON["inverse-bg"] : darkModule(frame).fill} media={appearance === "device" ? "(prefers-color-scheme: dark)" : undefined} />}
      {appearance === "dark" ? null : (
        <meta
          name="theme-color"
          content={practice ? PORTAL_GROUND.text : (SECTION_COLORS[frame].frame?.fill ?? PORTAL_GROUND.surface)}
          media={`(display-mode: standalone)${appearance === "device" ? " and (prefers-color-scheme: light)" : ""}`}
        />
      )}
      <style data-testid="section-colors">{sectionCss(section, frame) + darkCss(appearance, section, frame)}</style>
    </>
  );
}
