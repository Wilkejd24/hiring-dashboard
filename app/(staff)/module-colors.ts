import type { PortalModule } from "./modules";
import type { sectionOf } from "./nav-items";

/**
 * Story 19.5: a color for each module, the one place that holds the table (DESIGN.md "Module colors"). `accent` carries
 * white text; `softText` sits on `soft`. A new module or section must name its color here, or typecheck and
 * `tests/integration/module-colors.test.ts` fail.
 */
export type Palette = { accent: string; hover: string; soft: string; softText: string };

/** Communications is listed ahead of its module, so it has its color the day it arrives. */
export type Section = ReturnType<typeof sectionOf> | PortalModule["key"] | "communications";

const CHARCOAL: Palette = { accent: "#302F2E", hover: "#454443", soft: "#EFEDEA", softText: "#302F2E" };

export const SECTION_COLORS: Record<Section, Palette> = {
  receipts: { accent: "#A65A31", hover: "#8F4D2A", soft: "#FBEEE5", softText: "#8F4D2A" },
  hiring: { accent: "#3F6663", hover: "#34544F", soft: "#E4ECEB", softText: "#34544F" },
  onboarding: { accent: "#80632A", hover: "#6B5222", soft: "#F6EFDD", softText: "#6B5222" },
  communications: { accent: "#5F483D", hover: "#4B3830", soft: "#EFE7E2", softText: "#5F483D" },
  home: CHARCOAL,
  settings: CHARCOAL,
};

/** The accent behind or on a module's icon; none for Home, Settings and pages inside a module. */
export function moduleAccent(key: string): string | undefined {
  if (key === "home" || key === "settings" || !Object.hasOwn(SECTION_COLORS, key)) return undefined;
  return SECTION_COLORS[key as Section].accent;
}

/**
 * The portal's own variables for one section. Set on the root element, so the page body, portals, dialogs and toasts
 * all have them; `html:root` outranks the defaults in `globals.css`, which public pages keep.
 */
export function sectionCss(section: Section): string {
  const c = SECTION_COLORS[section];
  return `html:root{--accent:${c.accent};--accent-hover:${c.hover};--accent-soft:${c.soft};--accent-soft-text:${c.softText};--brand:${c.accent};--callout-bg:color-mix(in srgb, ${c.soft} 50%, white);--callout-border:color-mix(in srgb, ${c.accent} 22%, white)}`;
}
