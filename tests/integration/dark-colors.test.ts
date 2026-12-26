import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CREAM, DARK_AVATARS, DARK_CHART, DARK_CHART_OTHER, DARK_COMMON, DARK_GROUND, DARK_HOME, DARK_MODULES, DARK_RECEIPTS_GROUND, DARK_STATUS, darkCss, darkModule, darkRules } from "@/components/appearance/dark-colors";
import { SECTION_COLORS, sectionCss, type Section } from "@/components/appearance/module-colors";
import { appearanceOf } from "@/data/core/appearance";

/** Story 19.11: dark mode for the staff pages. */

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
type Pair = readonly [string, string, string?];
const atLeast = (least: number, pairs: readonly Pair[]) => {
  const low = pairs.filter(([a, b]) => contrast(a, b) < least).map(([a, b, what]) => `${what ?? ""} ${a} on ${b}: ${contrast(a, b).toFixed(2)}`);
  expect(low).toEqual([]);
};

const sections = Object.keys(SECTION_COLORS) as Section[];
const groundOf = (s: Section) => (s === "receipts" ? DARK_RECEIPTS_GROUND : DARK_GROUND);

describe("dark colors", () => {
  it.each(sections)("%s: text reads at 4.5:1, edges and marks at 3:1", (section) => {
    const g = groundOf(section);
    const m = darkModule(section);
    const grounds = [g.bg, g.surface, g["surface-subtle"], g["surface-sunken"]];
    const C = DARK_COMMON;
    atLeast(4.5, [
      ...grounds.flatMap((b): Pair[] => [
        [g.text, b, "text"],
        [g["text-muted"], b, "muted"],
        [m.ink, b, "link"],
        [C["espresso-ink"], b, "espresso"],
        [C["sage-ink"], b, "sage"],
      ]),
      [m.on, m.button, "button"],
      [m.on, m.hover, "button hover"],
      [m.softText, m.soft, "soft"],
      [m.onFill, m.fill, "frame"],
      [m.onFill, m.fillHover, "frame hover"],
      [m.pillText, CREAM, "pill"],
      [m.pillText, "#E6DAC9", "pill hover"],
      ["#FFFFFF", C["danger-solid"], "danger button"],
      ["#FFFFFF", C["danger-solid-hover"], "danger hover"],
      [C["inverse-text"], C["inverse-bg"], "saved message"],
      [C["inverse-muted"], C["inverse-bg"], "hand-in bar"],
    ]);
    atLeast(3, [
      ...[g.bg, g.surface].flatMap((b): Pair[] => [
        [g["border-strong"], b, "control edge"],
        [m.ink, b, "focus ring"],
        [C["danger-edge"], b, "error edge"],
        [C["sage-edge"], b, "sage edge"],
        [C["clay-edge"], b, "clay edge"],
        [C["wheat-edge"], b, "wheat edge"],
      ]),
      [g["text-faint"], g.surface, "faint icon"],
      [m.button, g.surface, "button edge"],
      [m.ink, C["inverse-bg"], "Hand in button's edge"],
      [m.onFill, m.fill, "focus ring in the frame"],
    ]);
  });

  it("the labels of the see-through bottom bar read over anything, light and dark (story 19.28)", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const light = (name: string) => css.match(new RegExp(`--${name}: (#[0-9A-F]{6})`))![1]!;
    const share = (text: string, from: RegExp) => Number(text.match(from)![1]) / 100;
    const mix = (a: string, b: string, part: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * part + parseInt(b.slice(i, i + 2), 16) * (1 - part)).toString(16).padStart(2, "0")).join("");
    const grounds = [
      [light("surface"), light("text"), light("text-muted"), share(css, /--glass: (\d+)%/)],
      [DARK_GROUND.surface, DARK_GROUND.text, DARK_GROUND["text-muted"], share(darkRules("home"), /--glass:(\d+)%/)],
    ] as const;
    // Black or white is the most the page can do to it.
    atLeast(4.5, grounds.flatMap(([surface, text, muted, solid]) => ["#000000", "#FFFFFF"].flatMap((page): Pair[] => [[mix(muted, text, 0.5), mix(surface, page, solid), `label over ${page}`], [text, mix(surface, page, solid), `open label over ${page}`]])));
  });

  it("chips, initials and modules shown outside themselves read", () => {
    atLeast(4.5, [
      ...Object.entries(DARK_STATUS).map(([name, [bg, text]]): Pair => [text, bg, name]),
      ...DARK_AVATARS.map(([bg, text]): Pair => [text, bg, "avatar"]),
    ]);
    atLeast(3, Object.entries(DARK_MODULES).map(([name, m]): Pair => [m.ink, DARK_HOME.fill, `${name} icon in the menu`]));
  });

  it("an entry of the menu under the pointer reads, and its edge shows (story 19.25)", () => {
    const rules = darkRules("home");
    const plain = rules.match(/--nav-plain-fill:(#[0-9A-F]{6})/)![1]!;
    expect(rules).toContain(`--nav-plain-on:${CREAM};`);
    expect(rules).toContain(`--nav-edge:${CREAM};`);
    atLeast(4.5, [[CREAM, plain, "Home and Settings"], ...Object.entries(DARK_MODULES).map(([name, m]): Pair => [m.onFill, m.fill, name])]);
    atLeast(3, [[CREAM, DARK_HOME.fill, "edge"]]);
  });

  it("tinted notices read: a palette color mixed into the card", () => {
    const mix = (color: string, share: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * share + parseInt(DARK_COMMON.tint.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("");
    const wheat = "#CCB587", sage = "#607962", clay = "#B26757";
    const globals = readFileSync("app/globals.css", "utf8").toUpperCase();
    for (const c of [wheat, sage, clay]) expect(globals, c).toContain(c);
    atLeast(4.5, [
      [DARK_GROUND.text, mix(wheat, 0.4), "sent step"],
      [DARK_COMMON["wheat-ink"], mix(wheat, 0.3), "sending"],
      [DARK_GROUND.text, mix(sage, 0.25), "completed step"],
      [DARK_COMMON["clay-ink"], mix(clay, 0.18), "not sent"],
      [DARK_GROUND.text, mix(clay, 0.12), "notice"],
      ["#FFFFFF", sage, "sent"],
      [DARK_GROUND.text, DARK_COMMON["alabaster-fill"], "banner"],
      [DARK_GROUND["text-muted"], DARK_COMMON["porcelain-fill"], "label"],
      [CREAM, DARK_COMMON["charcoal-fill"], "hint"],
    ]);
  });

  it("every slice of the wheel shows on its card, beside distinct neighbors", () => {
    atLeast(3, [...DARK_CHART, DARK_CHART_OTHER].map((c): Pair => [c, DARK_RECEIPTS_GROUND.surface, "slice"]));
    expect(new Set([...DARK_CHART, DARK_CHART_OTHER]).size).toBe(9);
  });

  it("modules stay apart, and no ground is pure black", () => {
    const all = Object.values(DARK_MODULES);
    expect(new Set(all.map((m) => m.fill)).size).toBe(all.length);
    expect(new Set(all.map((m) => m.button)).size).toBe(all.length);
    for (const c of [...Object.values(DARK_GROUND), ...Object.values(DARK_RECEIPTS_GROUND)]) expect(c).not.toBe("#000000");
  });
});

describe("the choice", () => {
  it("follows the device unless a known choice was made", () => {
    expect(appearanceOf("dark")).toBe("dark");
    expect(appearanceOf("light")).toBe("light");
    for (const other of [undefined, "", "DARK", "device", 1]) expect(appearanceOf(other)).toBe("device");
  });

  it("Light adds nothing; Dark and the device's dark are for the screen only, so prints stay light", () => {
    expect(darkCss("light", "home")).toBe("");
    expect(darkCss("dark", "home")).toMatch(/^@media screen\{html:root:root\{color-scheme:dark;/);
    expect(darkCss("device", "home")).toContain("@media screen and (prefers-color-scheme:dark){html:root:root{color-scheme:dark;");
  });

  it("dark sets every variable a section sets in light, so none is left behind", () => {
    const names = (css: string) => new Set([...css.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
    for (const section of sections) {
      const dark = names(darkRules(section));
      expect([...names(sectionCss(section))].filter((n) => !dark.has(n)), section).toEqual([]);
    }
  });

  it("each variable dark sets exists in light, in globals.css or for the section", () => {
    const light = readFileSync("app/globals.css", "utf8") + sectionCss("receipts");
    const set = [...darkRules("receipts").matchAll(/(--[\w-]+):/g)].map((m) => m[1]!);
    expect(set.filter((n) => !light.includes(`${n}:`))).toEqual([]);
  });
});

/**
 * A color written into a staff screen is right in one mode only. Use a variable (`bg-surface`, `text-text`, a chip) or
 * add one to `globals.css` with its dark value in `dark-colors.ts`.
 */
describe("staff screens", () => {
  const NOT_SCREENS = [
    // The tables of colors themselves.
    "components/appearance/module-colors.ts",
    "components/appearance/dark-colors.ts",
    // A picture's own paper, and the code to paste into the church's website.
    "components/files/picture.ts",
    "app/(staff)/receipts/practice/sample.ts",
    "app/(staff)/settings/website/kit.ts",
  ];
  const FIXED = /#[0-9a-f]{3,8}\b(?=["'`\]\s;,)])|\b(?:rgba?|hsla?|oklch)\(|,\s*(?:white|black)\)|\b(?:bg|text|border|outline|ring|fill|stroke|from|to)-(?:white|black)\b/gi;
  // White on a ground that is a dark enough color in both modes, a zoomed picture's backdrop, and a PDF's paper.
  const FINE = [/\bbg-(?:sage|danger-solid|charcoal)\b[^"`]*\btext-white\b/, /TONES\[link\.icon\]/, /backdrop:bg-black\/60/, /<iframe [^>]*bg-white/];

  it("have no color of their own", () => {
    const files = [...globSync("app/(staff)/**/*.{ts,tsx}"), ...globSync("components/**/*.{ts,tsx}")].filter((f) => !NOT_SCREENS.includes(f));
    expect(files.length).toBeGreaterThan(100);
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => {
          if (/^\s*(\/\/|\/?\*)/.test(line) || FINE.some((ok) => ok.test(line))) return [];
          return [...line.matchAll(FIXED)].map((m) => `${file}:${i + 1} ${m[0]}`);
        }),
    );
    expect(found).toEqual([]);
  });
});
