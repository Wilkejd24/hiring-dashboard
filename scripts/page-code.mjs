/**
 * Story 19.12: which script files each of the menu's pages needs beyond the staff frame's, so the browser can fetch
 * them ahead (components/page-changes/code-ahead.tsx). Read from what `next build` wrote; runs after every build.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const root = ".next/server/app/(staff)";
const name = "page_client-reference-manifest.js";
// The list is public: it names only what the menu can lead to (components/menu/nav-items.ts), and no other page.
const menu = new Set(JSON.parse(readFileSync("components/menu/menu-pages.json", "utf8")));

const pages = {};
for (const file of readdirSync(root, { recursive: true })) {
  if (!file.endsWith(name)) continue;
  const sandbox = { globalThis: {} };
  runInNewContext(readFileSync(join(root, file), "utf8"), sandbox);
  for (const manifest of Object.values(sandbox.globalThis.__RSC_MANIFEST)) {
    const frame = new Set(manifest.entryJSFiles["[project]/app/(staff)/layout"]);
    const files = [...new Set(Object.values(manifest.entryJSFiles).flat())].filter((f) => !frame.has(f));
    const address = "/" + file.split("/").slice(0, -1).filter((part) => !part.startsWith("(")).join("/");
    if (files.length && menu.has(address)) pages[address] = files.map((f) => `/_next/${f}`);
  }
}
if (!Object.keys(pages).length) throw new Error("page-code: no page found; has the build's layout changed?");
writeFileSync("public/page-code.json", JSON.stringify(pages));
