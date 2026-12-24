/** Writes the try-it page `menu-hover.html` from the portal's own colors and logos, and checks every pair of colors. Run: npx tsx draw.mjs <out folder> */
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, writeFileSync } from "node:fs";
import { SECTION_COLORS, PORTAL_GROUND } from "../../../app/(staff)/module-colors.ts";
import { DARK_MODULES, DARK_GROUND, CREAM } from "../../../app/(staff)/dark-colors.ts";
globalThis.React = React;
const { ICON } = await import("../../../app/(staff)/sidebar.tsx");
const { LOGO } = await import("../../../app/ui/icons.tsx");

const portal = `data:image/svg+xml;base64,${readFileSync(new URL("../../../public/staff-app/icon.svg", import.meta.url)).toString("base64")}`;
const TOP = [["home", "Home"], ["hiring", "Hiring", 3], ["onboarding", "Onboarding", 1], ["receipts", "Receipts", 2], ["communications", "Communications"], ["settings", "Settings"]];
const MODULES = ["hiring", "onboarding", "receipts", "communications"];
const PAGES = {
  hiring: [["today", "Today", 3], ["roles", "Roles"], ["reports", "Reports"], ["keep-in-mind", "Keep in mind"], ["hiring-settings", "Hiring settings"]],
  onboarding: [["new-hires", "New hires", 1], ["checklists", "Checklists"], ["good-to-know", "Good to know"]],
  receipts: [["my-receipts", "My receipts", 2], ["mileage", "Mileage"], ["spending", "Spending"], ["finance", "Finance"], ["receipts-settings", "Receipts settings"]],
  communications: [["this-week", "This week"], ["comms-calendar", "Calendar"], ["my-requests", "Requests"], ["comms-settings", "Communications settings"]],
};

// Home and Settings: a softer charcoal than the open page's, so the one under the pointer never looks open.
const CHARCOAL = { light: ["#5A5653", "#FFFFFF"], dark: ["#4A423D", CREAM] };
const look = (mode) => {
  const dark = mode === "dark";
  const mod = Object.fromEntries(MODULES.map((k) => { const l = SECTION_COLORS[k], d = DARK_MODULES[k]; return [k, dark ? { fill: d.fill, on: d.onFill, deep: d.fillHover, ink: d.ink, open: [CREAM, d.pillText] } : { fill: l.frame.fill, on: l.frame.onFill, deep: l.frame.fillHover, ink: l.accent, open: ["#FFFFFF", l.accent] }]; }));
  const g = dark ? DARK_GROUND : PORTAL_GROUND;
  return { mod, g, plain: { fill: g.surface, on: g.text, deep: g["surface-sunken"], open: dark ? [CREAM, "#26201C"] : ["#302F2E", "#FFFFFF"] }, hover: (k) => (mod[k] ? [mod[k].fill, mod[k].on] : CHARCOAL[mode]) };
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const pairs = [];
const need = (min, name, a, b) => pairs.push({ name, min, r: ratio(a, b) });
for (const mode of ["light", "dark"]) {
  const t = look(mode);
  for (const [k] of TOP) need(4.5, `${mode}: ${k} hovered, words and badge`, ...t.hover(k));
  for (const f of MODULES) {
    need(4.5, `${mode}: page of ${f} hovered`, t.mod[f].on, t.mod[f].deep);
    need(4.5, `${mode}: open page of ${f}`, ...t.mod[f].open);
    need(3, `${mode}: edge on ${f}`, t.mod[f].on, t.mod[f].fill);
  }
}
for (const p of pairs.filter((x) => x.r < x.min)) console.log("LOW", p.name, p.r.toFixed(2));
console.log(`${pairs.length} pairs, lowest words ${Math.min(...pairs.filter((p) => p.min === 4.5).map((p) => p.r)).toFixed(2)}, lowest edge ${Math.min(...pairs.filter((p) => p.min === 3).map((p) => p.r)).toFixed(2)}`);

const icon = (k) => renderToStaticMarkup(React.createElement(ICON[k], { size: k in LOGO ? 20 : 18 }));
function entry([key, label, n], frame, mode, { page = false, open = false, still = false } = {}) {
  const t = look(mode), f = frame ? t.mod[frame] : t.plain;
  const own = page || key === frame;
  const [bg, fg] = open ? f.open : own ? [f.deep, f.on] : t.hover(key);
  const ink = !frame && !open && t.mod[key] ? t.mod[key].ink : "currentColor";
  const [obg, ofg] = f.open;
  const vars = `--hb:${bg};--hf:${fg};--ink:${ink};--ob:${obg};--of:${ofg};--deep:${f.deep};--on:${f.on};--fill:${f.fill}`;
  return `<a href="#" ${still ? 'tabindex="-1"' : ""} class="e${open ? " open" : ""}${own && !open ? " own" : ""}${frame || mode === "dark" ? " edge" : ""}${still ? " still" : ""}" style="${vars}"${open ? ' aria-current="page"' : ""}><span class="i">${icon(key)}</span>${label}${n ? `<b class="n" aria-label="${n} waiting">${n}</b>` : ""}</a>`;
}
function menu(frame, mode) {
  const t = look(mode), f = frame ? t.mod[frame] : t.plain;
  const items = TOP.map((i) => entry(i[0] === frame ? i.slice(0, 2) : i, frame, mode, { open: !frame && i[0] === "home" }) + (i[0] === frame ? `<div class="sub">${PAGES[frame].map((p, at) => entry(p, frame, mode, { page: true, open: at === 0 })).join("")}</div>` : "")).join("");
  return `<nav class="m" aria-label="${frame ? `Inside ${frame}` : "On Home"}" style="background:${f.fill};color:${f.on};--ring:${f.on};${frame ? "" : `box-shadow:inset 0 0 0 1px ${t.g.border}`}"><div class="h"><img src="${portal}" alt="" width="36" height="36" style="${frame ? `box-shadow:0 0 0 1.5px ${mode === "dark" ? CREAM : "#fff"}` : ""}"><span><b>Christ Community</b><small>Staff portal</small></span></div>${items}</nav>`;
}
const still = (frame, mode) => { const t = look(mode), f = frame ? t.mod[frame] : t.plain; return `<div class="s" style="background:${f.fill};color:${f.on};${frame ? "" : `box-shadow:inset 0 0 0 1px ${t.g.border}`}">${TOP.map((i) => entry(i, frame, mode, { still: true })).join("")}</div>`; };
const NAMES = { hiring: "Inside Hiring", onboarding: "Inside Onboarding", receipts: "Inside Receipts", communications: "Inside Communications" };
const side = (mode) => { const t = look(mode); return `<main data-mode="${mode}" style="background:${t.g.bg};color:${t.g.text}"><div class="row">${[null, ...MODULES].map((f) => `<section><h2>${f ? NAMES[f] : "On Home"}</h2>${menu(f, mode)}</section>`).join("")}</div>
<div class="stills"><h2>Every button as it looks under the mouse</h2><div class="row">${[null, ...MODULES].map((f) => `<section>${still(f, mode)}</section>`).join("")}</div></div></main>`; };

const out = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Menu colors under the mouse</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.4 -apple-system,BlinkMacSystemFont,Inter,"Segoe UI",Roboto,sans-serif;background:#fff;color:#24221F}
header{padding:24px 28px 20px;display:flex;flex-wrap:wrap;gap:16px 40px;align-items:end}h1{font-size:24px;margin:0 0 4px;letter-spacing:-.01em}header p{margin:0;font-size:15px;color:#55514C;max-width:640px}
fieldset{border:0;padding:0;margin:0;display:flex;gap:6px}legend{padding:0;font-weight:600;margin-bottom:6px}fieldset label{display:flex;align-items:center;min-height:40px;padding:0 14px;border:1px solid #8C867F;border-radius:8px;font-weight:600;cursor:pointer}
fieldset input{position:absolute;opacity:0}fieldset label:has(:checked){background:#302F2E;color:#fff;border-color:#302F2E}fieldset label:has(:focus-visible){outline:2px solid #302F2E;outline-offset:2px}
main{display:none;padding:24px 28px 36px}body:has(#light:checked) main[data-mode=light],body:has(#dark:checked) main[data-mode=dark]{display:block}
h2{font-size:15px;margin:0 0 10px}.row{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}section{width:232px}.stills{margin-top:32px}
.m{border-radius:10px;padding:0 12px 14px;min-height:500px}.s{border-radius:10px;padding:12px;display:grid;gap:6px}.h{display:flex;gap:10px;align-items:center;padding:16px 4px}.h img{border-radius:8px}.h b,.h small{display:block;line-height:1.25}.h small{font-size:12px;font-weight:600}
.sub{padding-left:16px}.e{display:flex;align-items:center;gap:10px;min-height:37px;padding:8px 10px;border-radius:8px;margin-bottom:2px;font-weight:600;color:inherit;text-decoration:none;box-shadow:inset 0 0 0 1px transparent;transition:background-color .15s ease-out,color .15s ease-out,box-shadow .15s ease-out}.s .e{margin:0}
.i{width:20px;display:flex;justify-content:center;flex:none;color:var(--ink);transition:color .15s ease-out}.n{margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:10px;font-size:12px;line-height:20px;text-align:center;background:var(--on);color:var(--fill);transition:background-color .15s ease-out,color .15s ease-out}
.open{background:var(--ob);color:var(--of)}.open .i{color:inherit}.open .n{background:var(--of);color:var(--ob)}
.e:not(.open):is(:hover,:focus-visible,.still){background:var(--hb);color:var(--hf)}.e:not(.open):is(:hover,:focus-visible,.still) .i{color:inherit}.e:not(.open):is(:hover,:focus-visible,.still) .n{background:var(--hf);color:var(--hb)}
.edge:not(.open,.own):is(:hover,:focus-visible,.still){box-shadow:inset 0 0 0 1px var(--on)}
body:has(#quiet:checked) .m:not([aria-label="On Home"]) .e:not(.open):is(:hover,:focus-visible),body:has(#quiet:checked) section:not(:first-child) .still{background:var(--deep);color:var(--on);box-shadow:none}
body:has(#quiet:checked) .m:not([aria-label="On Home"]) .e:not(.open):is(:hover,:focus-visible) .n,body:has(#quiet:checked) section:not(:first-child) .still .n{background:var(--on);color:var(--deep)}
.e:focus-visible{outline:2px solid var(--ring);outline-offset:2px}.still{pointer-events:none}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style><header><div><h1>Move the mouse over any menu</h1><p>Only the button under the mouse changes. The page you are on keeps its own look: a white button inside a module, a dark one on Home.</p></div>
<fieldset><legend>Inside a module</legend><label><input type="radio" name="o" id="full" checked>1. Full color everywhere</label><label><input type="radio" name="o" id="quiet">2. Color on Home only, as today inside</label></fieldset>
<fieldset><legend>Look</legend><label><input type="radio" name="l" id="light" checked>Light</label><label><input type="radio" name="l" id="dark">Dark</label></fieldset></header>${side("light")}${side("dark")}
<script>addEventListener("click",(e)=>{if(e.target.closest("a"))e.preventDefault()})</script></html>`;
writeFileSync(`${process.argv[2] ?? "."}/menu-hover.html`, out);
