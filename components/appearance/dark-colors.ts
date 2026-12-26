import type { Appearance } from "@/data/core/appearance";
import type { Section } from "./module-colors";

/**
 * Story 19.11: the dark versions of the portal's own variables, the one place that holds them (DESIGN.md "Dark mode").
 * Light mode stays in `globals.css` and `module-colors.ts`. Staff pages only: the public, applicant and committee pages
 * never get these. `tests/integration/dark-colors.test.ts` checks every pair.
 */

export const CREAM = "#F3E9DC";
const ON_CREAM = "#26201C";

export const DARK_GROUND = {
  bg: "#1C1917",
  surface: "#282321",
  "surface-subtle": "#302A27",
  "surface-sunken": "#141110",
  border: "#3D3632",
  "border-strong": "#857A71",
  divider: "#362F2C",
  text: "#F2EBE2",
  "text-muted": "#BBB0A5",
  "text-faint": "#8C8178",
};

/** Receipts keeps a warmer ground of its own, as it does in light mode. */
export const DARK_RECEIPTS_GROUND: typeof DARK_GROUND = {
  bg: "#201814",
  surface: "#2D231E",
  "surface-subtle": "#362A24",
  "surface-sunken": "#17110E",
  border: "#453730",
  "border-strong": "#8C7C70",
  divider: "#3C3029",
  text: "#F2EBE2",
  "text-muted": "#C2B3A6",
  "text-faint": "#8C8178",
};

/** Chips and callouts: ground, then text. */
export const DARK_STATUS = {
  info: ["#22303F", "#A9C9EA"],
  warning: ["#3E2F14", "#F0C878"],
  "accent-chip": ["#472B1C", "#F2B48F"],
  danger: ["#4B2620", "#F5AF9F"],
  success: ["#23382A", "#A6D2AB"],
  neutral: ["#3B3531", "#D8CEC4"],
} as const;

export const DARK_AVATARS = [
  ["#4C3020", "#F0BE9E"],
  ["#2B3F3E", "#B3D0CE"],
  ["#303F2C", "#BAD2B2"],
  ["#433A22", "#E2CC97"],
  ["#443530", "#DDC2B5"],
] as const;

/** Buttons are a mid tone under `on`; links, icons and the focus ring are a light tint (`ink`); the frame is deep. */
export type DarkModule = { button: string; hover: string; on: string; ink: string; soft: string; softText: string; fill: string; fillHover: string; onFill: string; pillText: string };

export const DARK_MODULES: Record<Exclude<Section, "home" | "settings">, DarkModule> = {
  receipts: { button: "#B0603A", hover: "#9A5230", on: "#FFFFFF", ink: "#E9A27A", soft: "#43291C", softText: "#F2B48F", fill: "#7E4122", fillHover: "#925030", onFill: "#FFF7EE", pillText: "#7E4122" },
  hiring: { button: "#4A7A76", hover: "#3F6A66", on: "#FFFFFF", ink: "#92C2BD", soft: "#223835", softText: "#A9D2CD", fill: "#2B4F4B", fillHover: "#38615D", onFill: "#F2FAF8", pillText: "#2B4F4B" },
  onboarding: { button: "#8C6E30", hover: "#785E28", on: "#FFFFFF", ink: "#DCC48F", soft: "#3B3119", softText: "#E6D2A4", fill: "#73592A", fillHover: "#856638", onFill: "#FFF6E6", pillText: "#654A20" },
  communications: { button: "#8B6D58", hover: "#785C49", on: "#FFFFFF", ink: "#D3B2A2", soft: "#3C2F29", softText: "#DFC3B6", fill: "#5F483D", fillHover: "#70574A", onFill: "#FFF6F0", pillText: "#5F483D" },
};

/** Home and Settings: charcoal turned over, so a cream button with dark words and a frame like the cards. */
export const DARK_HOME: DarkModule = { button: CREAM, hover: "#DCCFBE", on: ON_CREAM, ink: CREAM, soft: "#3B332E", softText: CREAM, fill: DARK_GROUND.surface, fillHover: "#362F2B", onFill: DARK_GROUND.text, pillText: ON_CREAM };

export const darkModule = (section: Section): DarkModule => (section === "home" || section === "settings" ? DARK_HOME : DARK_MODULES[section]);

/** The Spending wheel, slot by slot as in light mode. The darkest ones are lifted, and charcoal becomes blue. */
export const DARK_CHART = ["#C06C3C", "#A3BAB7", "#94705F", "#CDB587", "#6B8F6F", "#DEB7A0", "#5E8BA8", "#CBCC96"];
export const DARK_CHART_OTHER = "#8A837C";

/** Everything that is the same in every section. */
export const DARK_COMMON = {
  "danger-solid": "#B4513D",
  "danger-solid-hover": "#A04532",
  "danger-edge": "#E5806C",
  paper: CREAM,
  tint: "#282321",
  "inverse-bg": "#4A3C34",
  "inverse-text": CREAM,
  "inverse-surface": CREAM,
  "inverse-muted": "#E8C4AC",
  "charcoal-ink": "#F2EBE2",
  "charcoal-fill": "#4A3C34",
  "espresso-ink": "#D8C6BA",
  "sage-ink": "#A6D2AB",
  "sage-edge": "#8DB392",
  "sage-deep": "#A6D2AB",
  "wheat-deep": "#C9A860",
  "clay-ink": "#F5AF9F",
  "clay-edge": "#E5806C",
  "wheat-ink": "#EBD3A0",
  "wheat-edge": "#C9A860",
  "porcelain-fill": "#1F1B19",
  "alabaster-fill": "#3F3630",
  "alabaster-edge": "#4A413B",
};

const vars = (set: Record<string, string>) => Object.entries(set).map(([name, value]) => `--${name}:${value}`).join(";");

const CHEVRON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23BBB0A5' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`;

/** The rules themselves; `html:root:root` outranks `sectionCss`. `frameOf` is the section whose color fills the frame. */
export function darkRules(section: Section, frameOf: Section = section): string {
  const page = darkModule(section);
  const frame = darkModule(frameOf);
  const filled = frameOf !== "home" && frameOf !== "settings";
  const ground = section === "receipts" ? DARK_RECEIPTS_GROUND : DARK_GROUND;
  const all: Record<string, string> = {
    ...ground,
    ...DARK_COMMON,
    "shadow-card": "0 1px 2px rgba(0,0,0,.28)",
    "shadow-pop": "0 10px 30px rgba(0,0,0,.55), 0 2px 8px rgba(0,0,0,.35)",
    backdrop: "rgba(10,7,5,.66)",
    "backdrop-pages": "rgba(10,7,5,.72)",
    "backdrop-viewer": "rgba(10,7,5,.72)",
    accent: page.button,
    "accent-hover": page.hover,
    "on-accent": page.on,
    "accent-ink": page.ink,
    brand: page.ink,
    "accent-soft": page.soft,
    "accent-soft-text": page.softText,
    "callout-bg": `color-mix(in srgb, ${page.soft} 60%, ${ground.surface})`,
    "callout-border": `color-mix(in srgb, ${page.ink} 35%, ${ground.surface})`,
    "frame-bg": frame.fill,
    "frame-text": frame.onFill,
    "frame-muted": filled ? frame.onFill : DARK_GROUND["text-muted"],
    "frame-hover": frame.fillHover,
    "frame-border": filled ? `color-mix(in srgb, ${frame.onFill} 16%, ${frame.fill})` : DARK_GROUND.border,
    "frame-focus": filled ? frame.onFill : CREAM,
    "pill-bg": CREAM,
    "pill-hover": "#E6DAC9",
    "pill-text": frame.pillText,
    "tab-pill-bg": filled ? frame.fill : CREAM,
    "tab-pill-text": filled ? frame.onFill : ON_CREAM,
    // Terracotta reads on the dark cards, not on a module's color.
    "mark-ring": filled ? CREAM : "transparent",
    "nav-plain-fill": "#4A423D",
    "nav-plain-on": CREAM,
    "nav-edge": CREAM,
    "set-head-fill": "#4A423D",
    "set-head-on": CREAM,
    knob: "#26201C",
    "mod-receipts-link": DARK_MODULES.receipts.ink,
    "chart-other": DARK_CHART_OTHER,
  };
  for (const [name, [bg, text]] of Object.entries(DARK_STATUS)) Object.assign(all, { [`${name}-bg`]: bg, [`${name}-text`]: text });
  DARK_AVATARS.forEach(([bg, text], i) => Object.assign(all, { [`avatar-${i + 1}-bg`]: bg, [`avatar-${i + 1}-text`]: text }));
  DARK_CHART.forEach((color, i) => (all[`chart-${i + 1}`] = color));
  for (const [key, m] of Object.entries(DARK_MODULES)) Object.assign(all, { [`mod-${key}-fill`]: m.fill, [`mod-${key}-on`]: m.onFill, [`mod-${key}-ink`]: m.ink, [`mod-${key}-deep`]: m.pillText });
  // In the frame: the portal's own ground, and on a fill the initials sit on a cream circle.
  const inFrame: Record<string, string> = { ...DARK_GROUND };
  if (filled) for (const n of [1, 2, 3, 4, 5]) Object.assign(inFrame, { [`avatar-${n}-bg`]: CREAM, [`avatar-${n}-text`]: frame.pillText });
  return [
    `html:root:root{color-scheme:dark;--glass:80%;${vars(all)}}`,
    // Behind the page: a phone shows it when scrolled past the edge.
    `html:root:root body{background:var(--bg)}`,
    `html:root:root [data-frame]{${vars(inFrame)}}`,
    // A control's edge is 3:1; a card's hairline, which shares the variable, stays faint.
    `html:root:root :is(input,select,textarea,button,header form,dialog a).border-border{border-color:var(--border-strong)}`,
    `html:root:root [aria-invalid=true]{border-color:var(--danger-edge)}`,
    `html:root:root [data-hand-in-bar] a{border-color:var(--accent-ink)}`,
    `html:root:root select.ui-select{background-image:${CHEVRON}}`,
  ].join("");
}

/** Nothing for Light. On screen only, so a printed page is always light. */
export function darkCss(appearance: Appearance, section: Section, frameOf: Section = section): string {
  if (appearance === "light") return "";
  const rules = darkRules(section, frameOf);
  return appearance === "dark" ? `@media screen{${rules}}` : `html:root{color-scheme:light dark}@media screen and (prefers-color-scheme:dark){${rules}}@media print{html:root{color-scheme:light}}`;
}
