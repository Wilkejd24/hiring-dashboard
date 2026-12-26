import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MODULES } from "@/components/menu/modules";
import { ICON } from "@/components/frame/sidebar";
import { LOGO } from "@/components/icons/icons";

/** Story 19.23: one set of logos, for Home, Settings and each module, and only for them. */
const drawn = Object.entries(LOGO).map(([key, Logo]) => ({ key, html: renderToStaticMarkup(createElement(Logo)) }));

describe("module logos", () => {
  it("has one for Home, Settings and each module, and no two alike", () => {
    expect(Object.keys(LOGO).sort()).toEqual(["home", "settings", ...MODULES.map((m) => m.key)].sort());
    expect(new Set(drawn.map((d) => d.html.match(/ d="([^"]+)"/)![1])).size).toBe(drawn.length);
  });

  it.each(drawn)("$key is one solid shape in the text's color, hidden from a screen reader", ({ html }) => {
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/stroke|#[0-9a-f]{3}|<(?:mask|defs|image|text)/i);
  });

  it("keeps line icons for the pages inside a module", () => {
    const logos = new Set<unknown>(Object.values(LOGO));
    expect(Object.entries(ICON).filter(([, Icon]) => logos.has(Icon)).map(([key]) => key).sort()).toEqual(Object.keys(LOGO).sort());
  });
});
