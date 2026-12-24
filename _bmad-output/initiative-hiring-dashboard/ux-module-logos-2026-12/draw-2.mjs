/** Round two's comparison picture: today, and the same pictures in the church symbol's style. Run: npx tsx draw-2.mjs <out folder> */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { House, Receipt, Car, ChartPie, Settings, Users, ClipboardCheck, Megaphone, BookUser } from "lucide-react";
import { SECTION_COLORS, PORTAL_GROUND } from "../../../app/(staff)/module-colors.ts";
import { DARK_MODULES, DARK_GROUND, CREAM } from "../../../app/(staff)/dark-colors.ts";
import { CHURCH_MARK_PATH } from "../../../app/ui/church-mark.tsx";
import { solid2, line2 } from "./marks-2.mjs";

const OUT = process.argv[2] ?? ".";
const icon = (I, size = 18) => renderToStaticMarkup(createElement(I, { size, strokeWidth: 1.75 }));
const portal = `data:image/svg+xml;base64,${readFileSync(new URL("../../../public/staff-app/icon.svg", import.meta.url)).toString("base64")}`;
const NAMES = { hiring: "Hiring", onboarding: "Onboarding", receipts: "Receipts", communications: "Communications" };
const LINES = { hiring: "2 open roles", onboarding: "1 new hire", receipts: "Receipts and mileage", communications: "Going out this week" };
const KEYS = Object.keys(NAMES);
const LUCIDE = { hiring: Users, onboarding: ClipboardCheck, receipts: Receipt, communications: Megaphone, directory: BookUser };
const DIRS = [
  { name: "Today", say: "Thin lines with round ends, from a free icon set.", mark: (k, s) => icon(LUCIDE[k], s), menu: 18, tile: 20, bar: 20 },
  { name: "1. Solid, like the symbol", say: "The same four pictures as solid shapes, with straight bars cut out of them.", mark: solid2, menu: 20, tile: 24, bar: 22 },
  { name: "2. Lines, like today", say: "Still lines, but bolder, with straight ends and the symbol’s square corner.", mark: line2, menu: 20, tile: 24, bar: 22 },
];
const theme = (dark) => ({ dark, g: dark ? DARK_GROUND : PORTAL_GROUND, homePill: dark ? [CREAM, "#26201C"] : ["#302F2E", "#FFFFFF"], pill: dark ? CREAM : "#FFFFFF",
  mods: Object.fromEntries(KEYS.map((k) => { const l = SECTION_COLORS[k], d = DARK_MODULES[k]; return [k, dark ? { fill: d.fill, on: d.onFill, ink: d.ink, pillText: d.pillText } : { fill: l.frame.fill, on: l.frame.onFill, ink: l.accent, pillText: l.accent }]; })) });
const entry = (mark, label, o = {}) => `<div class="e" style="${o.pill ? `background:${o.pill[0]};color:${o.pill[1]};` : ""}${o.in ? "margin-left:16px;" : ""}"><span class="i" style="width:20px;${o.ink ? `color:${o.ink}` : ""}">${mark}</span>${label}</div>`;
const head = (sub, ring) => `<div class="h"><img src="${portal}" width="36" height="36" style="border-radius:8px;box-shadow:0 0 0 1.5px ${ring}"><span><b>Christ Community</b><small style="color:${sub}">Staff portal</small></span></div>`;
function half(d, t) {
  const m = t.mods.receipts, g = t.g, ring = t.dark ? CREAM : "#fff";
  return `<div class="half" style="background:${g.bg};color:${g.text}">
  <div class="hero">${KEYS.map((k) => `<div style="color:${t.mods[k].ink}">${d.mark(k, 64)}</div>`).join("")}</div>
  <div class="row"><div class="m" style="background:${g.surface};box-shadow:inset 0 0 0 1px ${g.border}">${head(g["text-muted"], "transparent")}${entry(icon(House), "Home", { pill: t.homePill })}${KEYS.map((k) => entry(d.mark(k, d.menu), NAMES[k], { ink: t.mods[k].ink })).join("")}${entry(icon(Settings), "Settings")}</div>
  <div class="m" style="background:${m.fill};color:${m.on}">${head(m.on, ring)}${entry(icon(House), "Home")}${KEYS.map((k) => entry(d.mark(k, d.menu), NAMES[k]) + (k === "receipts" ? entry(icon(Receipt), "My receipts", { in: 1, pill: [t.pill, m.pillText] }) + entry(icon(Car), "Mileage", { in: 1 }) + entry(icon(ChartPie), "Spending", { in: 1 }) : "")).join("")}</div></div>
  <div class="two">${KEYS.map((k) => `<div class="t" style="background:${g.surface};box-shadow:inset 0 0 0 1px ${g.border}"><span class="sq" style="background:${t.mods[k].fill};color:${t.mods[k].on}">${d.mark(k, d.tile)}</span><span><b>${NAMES[k]}</b><small style="color:${g["text-muted"]}">${LINES[k]}</small></span></div>`).join("")}</div>
  <div class="two">${KEYS.map((k) => `<div class="b" style="background:${t.mods[k].fill};color:${t.mods[k].on}">${d.mark(k, d.bar)}<b>${NAMES[k]}</b></div>`).join("")}</div></div>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;padding:40px 44px 48px;width:1700px;background:#fff;color:#24221F;font:14px/1.4 Inter,sans-serif}
header{display:flex;justify-content:space-between;align-items:center;gap:40px;margin-bottom:30px}h1{font-size:32px;letter-spacing:-.01em;margin:0 0 6px}header p{font-size:16px;margin:0;max-width:860px;color:#55514C}
main{display:grid;grid-template-columns:repeat(3,1fr);gap:28px}h2{font-size:22px;margin:0 0 4px}section>p{font-size:15px;margin:0 0 14px;height:44px;color:#55514C}
.half{padding:22px;border-radius:14px;margin-bottom:18px;display:grid;gap:14px}.half+.half{margin-bottom:0}section .half:first-of-type{border:1px solid #E6E3DF}.hero{display:flex;justify-content:space-between;padding:4px 14px 12px}
.row{display:flex;gap:10px}.m{flex:1;border-radius:10px;padding:0 8px 12px}.h{display:flex;gap:10px;align-items:center;padding:14px 6px 12px}.h b{line-height:1.2;display:block}small{font-size:12.5px;display:block}
.e{display:flex;align-items:center;gap:10px;min-height:37px;padding:0 10px;border-radius:8px;font-weight:600;margin-bottom:2px}.i{display:flex;justify-content:center;flex:none}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.t{display:flex;gap:12px;border-radius:12px;padding:13px;align-items:center;white-space:nowrap}.t b{display:block}.sq{width:40px;height:40px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none}
.b{height:52px;display:flex;align-items:center;gap:10px;padding:0 14px;border-radius:8px;font-size:15px}
.next{display:flex;gap:18px;align-items:center;margin-top:18px;color:#4F5D6B}.next small{color:#55514C;font-size:14px}
</style><header><div><h1>Same pictures, drawn like your symbol</h1><p>What makes your symbol look the way it does: one solid color, true circles, straight bars with square ends, and one square corner at the top right.</p></div><svg width="104" height="104" viewBox="0 0 800 800" fill="#BF6F42"><path fill-rule="evenodd" d="${CHURCH_MARK_PATH}"/></svg></header>
<main>${DIRS.map((d) => `<section><h2>${d.name}</h2><p>${d.say}</p>${half(d, theme(false))}${half(d, theme(true))}<div class="next">${d.mark("directory", 44)}${d.mark("directory", 20)}<small>A later module, such as a staff directory</small></div></section>`).join("")}</main>`;
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const p = await browser.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 2 });
await p.setContent(html);
await p.screenshot({ path: `${OUT}/module-logos-3-symbol-style.png`, fullPage: true });
await browser.close();
