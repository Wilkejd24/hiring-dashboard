import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PORTAL_GROUND, RECEIPTS_GROUND, SECTION_COLORS, frameSection, frameVars, moduleAccent, moduleTint, sectionCss, type Section } from "@/components/appearance/module-colors";
import { MODULES } from "@/components/menu/modules";
import { sectionOf } from "@/components/menu/nav-items";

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
      // Shown outside the module through a variable, which dark mode sets differently (story 19.11).
      expect(moduleAccent(key), key).toBe(`var(--mod-${key}-ink)`);
      expect(sectionCss("home"), key).toContain(`--mod-${key}-ink:${SECTION_COLORS[key].accent};`);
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

  it("every module fills the frame, and Home and Settings do not (story 19.6)", () => {
    for (const key of moduleKeys) expect(SECTION_COLORS[key].frame, key).not.toBeNull();
    expect(SECTION_COLORS.home.frame).toBeNull();
    expect(SECTION_COLORS.settings.frame).toBeNull();
    expect(new Set(moduleKeys.map((k) => SECTION_COLORS[k].frame!.fill)).size).toBe(moduleKeys.length);
  });

  it.each(Object.keys(SECTION_COLORS) as Section[])("%s: everything on the frame reads", (key) => {
    const v = frameVars(key);
    // Text: at rest and under a pointer, the muted line, the open entry's pill, the initials' circle.
    const text = [
      [v["frame-text"], v["frame-bg"]],
      [v["frame-text"], v["frame-hover"]],
      [v["frame-muted"], v["frame-bg"]],
      [v["pill-text"], v["pill-bg"]],
      [v["pill-text"], v["pill-hover"]],
    ] as const;
    for (const [fg, bg] of text) expect(contrast(fg!, bg!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    // Focus ring and icons, including the phone bar's pill.
    const marks = [
      [v["frame-focus"], v["frame-bg"]],
      [v["tab-pill-text"], v["tab-pill-bg"]],
    ] as const;
    for (const [fg, bg] of marks) expect(contrast(fg!, bg!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it("on the white menu each entry has its module's color under the pointer, and it reads (story 19.25)", () => {
    for (const key of moduleKeys) {
      expect(moduleTint(key), key).toEqual({ "--tint": `var(--mod-${key}-fill)`, "--tint-on": `var(--mod-${key}-on)` });
      expect(contrast(SECTION_COLORS[key].frame!.onFill, SECTION_COLORS[key].frame!.fill), key).toBeGreaterThanOrEqual(4.5);
    }
    for (const key of ["home", "settings"]) expect(moduleTint(key), key).toEqual({ "--tint": "var(--nav-plain-fill)", "--tint-on": "var(--nav-plain-on)" });
    expect(moduleTint("roles")).toBeUndefined();
    const globals = readFileSync("app/globals.css", "utf8");
    const [plain, on] = ["fill", "on"].map((n) => globals.match(new RegExp(`--nav-plain-${n}: (#[0-9A-F]{6});`))![1]!);
    expect(contrast(on!, plain!)).toBeGreaterThanOrEqual(4.5);
    // Home open and Settings under the pointer are not the same.
    expect(plain).not.toBe(SECTION_COLORS.home.accent);
  });

  it("the fills are the approved ones", () => {
    expect(moduleKeys.map((k) => [k, SECTION_COLORS[k].frame!.fill, SECTION_COLORS[k].frame!.onFill])).toEqual(
      expect.arrayContaining([
        ["hiring", "#3F6663", "#FFFFFF"],
        ["receipts", "#A65A31", "#FFFFFF"],
        ["communications", "#5F483D", "#FFFFFF"],
        ["onboarding", "#CCB587", "#302F2E"],
      ]),
    );
    expect(sectionCss("onboarding")).toContain("--frame-bg:#CCB587;");
    // Buttons and links on white keep the deepened wheat.
    expect(sectionCss("onboarding")).toContain("--accent:#80632A;");
    expect(sectionCss("home")).toContain("--frame-bg:#FFFFFF;");
  });

  it("a module that is not in the menu keeps the white frame, with its accent in the page (story 19.7)", () => {
    const menu = ["home", "hiring", "settings"];
    expect(frameSection("receipts", menu)).toBe("settings");
    expect(frameSection("hiring", menu)).toBe("hiring");
    const closed = sectionCss("receipts", frameSection("receipts", menu));
    expect(closed).toContain("--frame-bg:#FFFFFF;");
    expect(closed).toContain("--accent:#A65A31;");
    expect(closed).not.toContain("--avatar-1-bg");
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
