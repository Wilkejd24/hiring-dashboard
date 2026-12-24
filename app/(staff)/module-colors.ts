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
 * Inside Receipts the old receipt app's warm ground, cards, chips, lists and shadows come along (hiring manager,
 * 2026-12-24), by giving the portal's own variables its colors. The frame around the pages (`data-frame`) keeps the
 * portal's.
 */
export const RECEIPTS_GROUND = {
  bg: "#F7F3EB",
  surface: "#FDFBF7",
  "surface-subtle": "#F9F6EF",
  "surface-sunken": "#F0EADD",
  border: "#E9E2D6",
  "border-strong": "#DCD2C1",
  divider: "#EEE8DD",
  text: "#302F2E",
  "text-muted": "#5F5D5B",
  "neutral-bg": "#F5F0E4",
  "neutral-text": "#302F2E",
  "shadow-card": "0 1px 2px rgba(95,72,61,.06), 0 4px 12px rgba(95,72,61,.08)",
};

/** What `globals.css` sets for the same names, for the frame. `module-colors.test.ts` holds the two together. */
export const PORTAL_GROUND: typeof RECEIPTS_GROUND = {
  bg: "#F5F4F2",
  surface: "#FFFFFF",
  "surface-subtle": "#FAF9F7",
  "surface-sunken": "#EFEDEA",
  border: "#E6E3DF",
  "border-strong": "#D4D0CA",
  divider: "#EEECE8",
  text: "#24221F",
  "text-muted": "#6B6762",
  "neutral-bg": "#F0EEEB",
  "neutral-text": "#55514C",
  "shadow-card": "0 1px 2px rgba(36, 34, 31, 0.04), 0 1px 1px rgba(36, 34, 31, 0.02)",
};

const vars = (set: Record<string, string>) => Object.entries(set).map(([name, value]) => `--${name}:${value}`).join(";");

/**
 * The portal's own variables for one section. Set on the root element, so the page body, portals, dialogs and toasts
 * all have them; `html:root` outranks the defaults in `globals.css`, which public pages keep.
 */
export function sectionCss(section: Section): string {
  const c = SECTION_COLORS[section];
  const ground = section === "receipts" ? `html:root{${vars(RECEIPTS_GROUND)}}html:root [data-frame]{${vars(PORTAL_GROUND)}}` : "";
  return `${ground}html:root{--accent:${c.accent};--accent-hover:${c.hover};--accent-soft:${c.soft};--accent-soft-text:${c.softText};--brand:${c.accent};--callout-bg:color-mix(in srgb, ${c.soft} 50%, white);--callout-border:color-mix(in srgb, ${c.accent} 22%, white)}`;
}
