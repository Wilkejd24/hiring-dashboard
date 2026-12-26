import type { PortalModule } from "@/components/menu/modules";
import type { sectionOf } from "@/components/menu/nav-items";

/**
 * Story 19.5: a color for each module, the one place that holds the table (DESIGN.md "Module colors"). `accent` carries
 * white text; `softText` sits on `soft`. A new module or section must name its color here, or typecheck and
 * `tests/integration/module-colors.test.ts` fail.
 */
export type Palette = { accent: string; hover: string; soft: string; softText: string; frame: Fill | null };

/**
 * Story 19.6: what fills the frame (the side menu, and the top bar on a phone) inside a module: the fill, its text and
 * icons, and the fill under a pointer. Home and Settings have none: their frame stays white.
 */
export type Fill = { fill: string; onFill: string; fillHover: string };

/** Communications is listed ahead of its module, so it has its color the day it arrives. */
export type Section = ReturnType<typeof sectionOf> | PortalModule["key"] | "communications";

const CHARCOAL: Palette = { accent: "#302F2E", hover: "#454443", soft: "#EFEDEA", softText: "#302F2E", frame: null };

export const SECTION_COLORS: Record<Section, Palette> = {
  receipts: { accent: "#A65A31", hover: "#8F4D2A", soft: "#FBEEE5", softText: "#8F4D2A", frame: { fill: "#A65A31", onFill: "#FFFFFF", fillHover: "#8F4D2A" } },
  hiring: { accent: "#3F6663", hover: "#34544F", soft: "#E4ECEB", softText: "#34544F", frame: { fill: "#3F6663", onFill: "#FFFFFF", fillHover: "#34544F" } },
  onboarding: { accent: "#80632A", hover: "#6B5222", soft: "#F6EFDD", softText: "#6B5222", frame: { fill: "#CCB587", onFill: "#302F2E", fillHover: "#D8C69F" } },
  communications: { accent: "#5F483D", hover: "#4B3830", soft: "#EFE7E2", softText: "#5F483D", frame: { fill: "#5F483D", onFill: "#FFFFFF", fillHover: "#4B3830" } },
  home: CHARCOAL,
  settings: CHARCOAL,
};

/** The accent behind or on a module's icon; none for Home, Settings and pages inside a module. */
export function moduleAccent(key: string): string | undefined {
  if (key === "home" || key === "settings" || !Object.hasOwn(SECTION_COLORS, key)) return undefined;
  return `var(--mod-${key}-ink)`;
}

/** Story 19.25: what an entry of the white menu turns to under the pointer; none for a page inside a module. */
export function moduleTint(key: string): { "--tint": string; "--tint-on": string } | undefined {
  if (!Object.hasOwn(SECTION_COLORS, key)) return undefined;
  const name = SECTION_COLORS[key as Section].frame ? `mod-${key}` : "nav-plain";
  return { "--tint": `var(--${name}-fill)`, "--tint-on": `var(--${name}-on)` };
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

/**
 * Story 19.7: the frame is filled only for a module that is in the viewer's menu. A closed module's settings page keeps
 * the white frame, with its own accent in the page.
 */
export const frameSection = (section: Section, menu: readonly string[]): Section => (menu.includes(section) ? section : "settings");

/** `share` of one color over another, as a hex value. */
const mix = (top: string, under: string, share: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * share + parseInt(under.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/**
 * The frame's own variables (`--frame-*`, and the pill that marks the open entry). Components in the frame use these;
 * popups opened from it use the portal's ordinary ones, so they stay white.
 */
export function frameVars(section: Section): Record<string, string> {
  const { accent, hover, frame } = SECTION_COLORS[section];
  const { "surface-sunken": sunken, surface, border, text, "text-muted": muted } = PORTAL_GROUND;
  return frame
    ? {
        "frame-bg": frame.fill,
        "frame-text": frame.onFill,
        "frame-muted": frame.onFill,
        "frame-hover": frame.fillHover,
        "frame-border": `color-mix(in srgb, ${frame.onFill} 22%, ${frame.fill})`,
        "frame-focus": frame.onFill,
        "pill-bg": "#FFFFFF",
        "pill-hover": mix(accent, "#FFFFFF", 0.05),
        "pill-text": accent,
        "tab-pill-bg": frame.fill,
        "tab-pill-text": frame.onFill,
      }
    : {
        "frame-bg": surface,
        "frame-text": text,
        "frame-muted": muted,
        "frame-hover": sunken,
        "frame-border": border,
        "frame-focus": accent,
        "pill-bg": accent,
        "pill-hover": hover,
        "pill-text": "#FFFFFF",
        "tab-pill-bg": accent,
        "tab-pill-text": "#FFFFFF",
      };
}

const vars = (set: Record<string, string>) => Object.entries(set).map(([name, value]) => `--${name}:${value}`).join(";");

/** Each module's own colors, for what shows a module outside itself: its icon in the menu and in its rows on Home. */
const moduleVars = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(SECTION_COLORS).flatMap(([key, c]) =>
      c.frame ? [[`mod-${key}-fill`, c.frame.fill], [`mod-${key}-on`, c.frame.onFill], [`mod-${key}-ink`, c.accent], [`mod-${key}-deep`, c.hover]] : [],
    ),
  );

/**
 * The portal's own variables for one section. Set on the root element, so the page body, portals, dialogs and toasts
 * all have them; `html:root` outranks the defaults in `globals.css`, which public pages keep.
 */
export function sectionCss(section: Section, frameOf: Section = section): string {
  const c = SECTION_COLORS[section];
  const ground = section === "receipts" ? `html:root{${vars(RECEIPTS_GROUND)}}html:root [data-frame]{${vars(PORTAL_GROUND)}}` : "";
  // On a fill the initials in the top bar sit on a white circle.
  const initials = SECTION_COLORS[frameOf].frame ? `html:root [data-frame]{${vars(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`avatar-${n}-bg`, "#FFFFFF"])))}}` : "";
  return `${ground}${initials}html:root{${vars(moduleVars())};${vars(frameVars(frameOf))};--accent:${c.accent};--accent-hover:${c.hover};--accent-soft:${c.soft};--accent-soft-text:${c.softText};--brand:${c.accent};--callout-bg:color-mix(in srgb, ${c.soft} 50%, white);--callout-border:color-mix(in srgb, ${c.accent} 22%, white)}`;
}
