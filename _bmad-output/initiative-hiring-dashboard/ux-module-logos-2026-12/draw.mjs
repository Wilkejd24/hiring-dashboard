/** Draws the comparison pictures. Colors come from module-colors.ts and dark-colors.ts. Run: npx tsx draw.mjs <out folder> */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { House, Inbox, Receipt, Car, ChartPie, Settings, Users, ListChecks, List, BookOpen } from "lucide-react";
import { SECTION_COLORS, PORTAL_GROUND } from "../../../app/(staff)/module-colors.ts";
import { DARK_MODULES, DARK_GROUND, CREAM } from "../../../app/(staff)/dark-colors.ts";
import { tile, solid, blocks } from "./marks.mjs";

const OUT = process.argv[2] ?? ".";
const line = (I, size = 18) => renderToStaticMarkup(createElement(I, { size, strokeWidth: 1.75 }));
const portal = `data:image/svg+xml;base64,${readFileSync(new URL("../../../public/staff-app/icon.svg", import.meta.url)).toString("base64")}`;
const NAMES = { hiring: "Hiring", onboarding: "Onboarding", receipts: "Receipts", communications: "Communications" };
const LINES = { hiring: "2 open roles", onboarding: "1 new hire, nothing late", receipts: "Receipts and mileage", communications: "What’s going out this week" };
const KEYS = Object.keys(NAMES);
// Not a module yet, so it has no color yet: Slate, from the portal's button tiles, stands in.
const NEXT = { fill: "#4F5D6B", on: "#FFFFFF", ink: "#4F5D6B" }, NEXT_DARK = { fill: "#3D4A57", on: "#F4F8FB", ink: "#A9BCCD" };

const theme = (dark) => {
  const mods = Object.fromEntries(KEYS.map((k) => {
    const l = SECTION_COLORS[k], d = DARK_MODULES[k];
    return [k, dark ? { fill: d.fill, on: d.onFill, ink: d.ink, pillText: d.pillText } : { fill: l.frame.fill, on: l.frame.onFill, ink: l.accent, pillText: l.accent }];
  }));
  mods.directory = dark ? NEXT_DARK : NEXT;
  const g = dark ? DARK_GROUND : PORTAL_GROUND;
  return { dark, mods, g, pill: dark ? CREAM : "#FFFFFF", homePill: dark ? [CREAM, "#26201C"] : ["#302F2E", "#FFFFFF"] };
};

/** Each direction: its mark on the white menu, on a fill (or a pill), and on Home. */
const DIRS = [
  { id: "A", name: "Little signs", say: "A small tile in the module’s color with one solid thing on it. Made the same way as the portal’s own icon.",
    plain: (k, s, t) => tile(k, s, t.mods[k].on, t.mods[k].fill), on: (k, s, fg, bg) => tile(k, s, fg, `color-mix(in srgb, ${fg} 17%, ${bg})`, 80), menu: 24, home: 40, bar: 30 },
  { id: "B", name: "Solid shapes", say: "No tile. One filled shape in the module’s color. Pages inside a module keep their thin lines.",
    plain: (k, s, t, bg) => solid(k, s, t.mods[k].ink, bg), on: (k, s, fg, bg) => solid(k, s, fg, bg), menu: 20, home: 36, bar: 24 },
  { id: "C", name: "Building blocks", say: "Circles, arches and bars in two tones, fitted together like cut paper.",
    plain: (k, s, t, bg) => blocks(k, s, t.mods[k].ink, bg), on: (k, s, fg, bg) => blocks(k, s, fg, bg), menu: 20, home: 36, bar: 24 },
];

const entry = (icon, label, o = {}) => `<div class="e" style="${o.pill ? `background:${o.pill[0]};color:${o.pill[1]};` : ""}${o.in ? "margin-left:16px;" : ""}"><span class="i" style="width:${o.w}px">${icon}</span>${label}</div>`;
const head = (sub, ring) => `<div class="h"><img src="${portal}" width="36" height="36" style="border-radius:8px;box-shadow:0 0 0 1.5px ${ring}"><span><b>Christ Community</b><small style="color:${sub}">Staff portal</small></span></div>`;

function menuHome(d, t) {
  return `<div class="m" style="background:${t.g.surface};color:${t.g.text};border:1px solid ${t.g.border}">${head(t.g["text-muted"], "transparent")}
    ${entry(line(House), "Home", { pill: t.homePill, w: d.menu })}${KEYS.map((k) => entry(d.plain(k, d.menu, t, t.g.surface), NAMES[k], { w: d.menu })).join("")}${entry(line(Settings), "Settings", { w: d.menu })}</div>`;
}
const PAGES = { receipts: [[Receipt, "My receipts"], [Car, "Mileage"], [ChartPie, "Spending"]], onboarding: [[Users, "New hires"], [List, "Checklists"], [BookOpen, "Good to know"]], };
function menuIn(d, t, open) {
  const m = t.mods[open], ring = t.dark ? CREAM : "#fff";
  return `<div class="m" style="background:${m.fill};color:${m.on};border:1px solid ${m.fill}">${head(m.on, ring)}
    ${entry(line(House), "Home", { w: d.menu })}${KEYS.map((k) => entry(d.on(k, d.menu, m.on, m.fill), NAMES[k], { w: d.menu }) + (k === open ? PAGES[k].map(([I, n], i) => entry(line(I), n, { in: 1, w: 18, pill: i === 0 ? [t.pill, m.pillText] : null })).join("") : "")).join("")}</div>`;
}
const homeTile = (d, t, k, name, sub) => `<div class="t" style="background:${t.g.surface};color:${t.g.text};border:1px solid ${t.g.border}"><span class="i" style="width:40px;height:40px">${d.plain(k, d.home, t, t.g.surface)}</span><span><b>${name}</b><small style="color:${t.g["text-muted"]}">${sub}</small></span></div>`;
const bar = (d, t, k) => { const m = t.mods[k]; return `<div class="b" style="background:${m.fill};color:${m.on}">${d.on(k, d.bar, m.on, m.fill)}<b>${NAMES[k]}</b><i>${line(Settings, 20)}</i></div>`; };

function column(d, t) {
  const mt = t.g["text-muted"];
  return `<section><h2><em>${d.id}</em>${d.name}</h2><p style="color:${mt}">${d.say}</p>
  <div class="hero">${KEYS.map((k) => `<div>${d.plain(k, 88, t, t.g.bg)}<small>${NAMES[k]}</small></div>`).join("")}</div>
  <h3>The menu, on Home and inside a module</h3><div class="row">${menuHome(d, t)}${menuIn(d, t, "receipts")}</div>
  <div class="row" style="margin-top:12px">${menuIn(d, t, "onboarding")}<div class="side"><h3 style="margin-top:0">At 20 pixels</h3><div class="s20">${KEYS.map((k) => d.plain(k, 20, t, t.g.bg)).join("")}</div>
  <h3>The next module</h3><div class="next">${d.plain("directory", 56, t, t.g.bg)}${d.plain("directory", 20, t, t.g.bg)}</div><small style="color:${mt}">Staff directory, drawn the same way to show the set can grow. Its color is a stand-in.</small></div></div>
  <h3>Home</h3><div class="tiles">${KEYS.map((k) => homeTile(d, t, k, NAMES[k], LINES[k])).join("")}</div>
  <h3>Top of the phone</h3><div class="bars">${KEYS.map((k) => bar(d, t, k)).join("")}</div></section>`;
}

const today = (t) => `<div class="today" style="color:${t.g["text-muted"]}">Staff portal’s icon<img src="${portal}" width="56" height="56" style="border-radius:12.6px"></div>`;
const page = (dark) => { const t = theme(dark); return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;padding:44px 48px 52px;width:1760px;background:${t.g.bg};color:${t.g.text};font:14px/1.4 Inter,sans-serif}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:26px}h1{font-size:32px;letter-spacing:-.01em;margin:0}.today{display:flex;gap:12px;align-items:center}
main{display:grid;grid-template-columns:repeat(3,1fr);gap:52px}h2{font-size:23px;margin:0 0 4px;display:flex;gap:10px}h2 em{font-style:normal;opacity:.55}h3{font-size:14px;margin:26px 0 10px}p{font-size:15px;margin:0;min-height:44px}
.hero{display:flex;justify-content:space-between;margin-top:22px}.hero>div{display:flex;flex-direction:column;align-items:center;gap:9px;width:104px}small{font-size:13px;display:block}
.row{display:flex;gap:12px;align-items:stretch}.m{width:240px;flex:1;border-radius:10px;padding:0 10px 14px}.h{display:flex;gap:10px;align-items:center;padding:14px 6px 12px}.h small{font-size:12px;font-weight:600}.h b{line-height:1.2;display:block}
.e{display:flex;align-items:center;gap:10px;min-height:37px;padding:0 10px;border-radius:8px;font-weight:600;margin-bottom:2px}.i{display:flex;align-items:center;justify-content:center;flex:none}
.side{flex:1;padding:6px 0 0 10px}.s20,.next{display:flex;gap:18px;align-items:center}.next{margin-bottom:10px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:12px}.t{display:flex;gap:12px;border-radius:12px;padding:14px;align-items:flex-start}.t b{display:block}
.bars{display:grid;grid-template-columns:1fr 1fr;gap:12px}.b{height:56px;display:flex;align-items:center;gap:10px;padding:0 14px;border-radius:8px;font-size:15px}.b i{margin-left:auto;display:flex}
</style><header><h1>Module logos: three directions, ${dark ? "dark" : "light"} mode</h1>${today(t)}</header><main>${DIRS.map((d) => column(d, t)).join("")}</main>`; };

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const p = await browser.newPage({ viewport: { width: 1760, height: 1200 }, deviceScaleFactor: 2 });
for (const dark of [false, true]) { await p.setContent(page(dark)); await p.screenshot({ path: `${OUT}/module-logos-${dark ? "2-dark" : "1-light"}.png`, fullPage: true }); }
await browser.close();
