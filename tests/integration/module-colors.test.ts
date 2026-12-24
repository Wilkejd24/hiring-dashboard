import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PORTAL_GROUND, RECEIPTS_GROUND, SECTION_COLORS, moduleAccent, sectionCss, type Section } from "@/app/(staff)/module-colors";
import { MODULES } from "@/app/(staff)/modules";
import { sectionOf } from "@/app/(staff)/nav-items";

/** Story 19.5: a color for each module. */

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

const moduleKeys = [...new Set<string>([...MODULES.map((m) => m.key), "communications"])] as Section[];

describe("module colors", () => {
  it("every module names its color", () => {
    for (const key of moduleKeys) {
      expect(SECTION_COLORS[key], key).toBeDefined();
      expect(moduleAccent(key), key).toBe(SECTION_COLORS[key].accent);
    }
  });

  it("no two modules share a color, and none is Home's", () => {
    const accents = moduleKeys.map((k) => SECTION_COLORS[k].accent);
    expect(new Set([...accents, SECTION_COLORS.home.accent]).size).toBe(accents.length + 1);
  });

  it.each(Object.entries(SECTION_COLORS))("%s reads at 4.5:1 or better", (_, c) => {
    const pairs = [
      ["#FFFFFF", c.accent],
      ["#FFFFFF", c.hover],
      [c.softText, c.soft],
      // Links and the chosen tab, on a card and on the staff page.
      [c.accent, "#FFFFFF"],
      [c.accent, "#F5F4F2"],
    ] as const;
    for (const [fg, bg] of pairs) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("a page takes its section's color, wherever it lives", () => {
    const accentOf = (path: string) => SECTION_COLORS[sectionOf(path)].accent;
    expect(accentOf("/roles/1/applications/2")).toBe(SECTION_COLORS.hiring.accent);
    expect(accentOf("/my-tasks")).toBe(SECTION_COLORS.home.accent);
    expect(accentOf("/settings")).toBe(SECTION_COLORS.settings.accent);
    expect(accentOf("/settings/users/1")).toBe(SECTION_COLORS.settings.accent);
    expect(accentOf("/settings/access-log")).toBe(SECTION_COLORS.settings.accent);
    expect(accentOf("/settings/onboarding/1")).toBe(SECTION_COLORS.onboarding.accent);
    expect(accentOf("/settings/calendar")).toBe(SECTION_COLORS.hiring.accent);
    expect(accentOf("/settings/records")).toBe(SECTION_COLORS.hiring.accent);
    expect(accentOf("/settings/receipts/move")).toBe(SECTION_COLORS.receipts.accent);
    expect(accentOf("/settings/communications/places")).toBe(SECTION_COLORS.communications.accent);
    expect(accentOf("/onboarding/2")).toBe(SECTION_COLORS.onboarding.accent);
    expect(accentOf("/receipts/mileage")).toBe(SECTION_COLORS.receipts.accent);
    expect(sectionCss("hiring")).toContain("--accent:#3F6663;");
    expect(sectionCss("hiring")).toContain("--brand:#3F6663;");
  });

  it("Receipts has its warm ground, which reads at 4.5:1, and the frame keeps the portal's", () => {
    const g = RECEIPTS_GROUND;
    const { accent } = SECTION_COLORS.receipts;
    const pairs = [
      [g.text, g.bg],
      [g.text, g["surface-sunken"]],
      [g["text-muted"], g.bg],
      [g["text-muted"], g["surface-sunken"]],
      [g["neutral-text"], g["neutral-bg"]],
      [accent, g.bg],
      [accent, g.surface],
    ] as const;
    for (const [fg, bg] of pairs) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(sectionCss("receipts")).toContain(`--bg:${g.bg};`);
    expect(sectionCss("receipts")).toContain("[data-frame]{--bg:#F5F4F2;");
    expect(sectionCss("hiring")).not.toContain("--bg:");
    const globals = readFileSync("app/globals.css", "utf8");
    for (const [name, value] of Object.entries(PORTAL_GROUND)) expect(globals, name).toContain(`--${name}: ${value};`);
  });
});
