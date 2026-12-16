// Screenshots of job-postings.html. Run from the repo root:
//   node _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/mockups/shots.cjs
const { chromium } = require("playwright");
const path = require("path");
const DIR = path.resolve(__dirname, "..");
const L = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const P = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SHOTS = [
  ["01-editor-write", "editor&dirty=1", [["laptop", L, true], ["phone", P, true]]],
  ["02-editor-preview", "editor-preview", [["laptop", L, true], ["phone", P, true]]],
  ["03-editor-help", "editor&help=1", [["phone", P, true]]],
  ["04-review-step", "review", [["laptop", L, false], ["phone", P, false]]],
  ["05-job-page-markdown", "job-md", [["laptop", L, true], ["phone", P, true]]],
  ["06-staff-preview", "preview", [["laptop", L, true], ["phone", P, true]]],
  ["07-share-card-job", "og", [["1200x630", { viewport: { width: 1200, height: 630 } }, false]]],
  ["08-share-card-list", "og-list", [["1200x630", { viewport: { width: 1200, height: 630 } }, false]]],
  ["09-shared-link", "share", [["phone", P, false]]],
  ["10-staff-share-menu", "share-staff", [["laptop", L, false]]],
  ["11-public-share", "share-public", [["laptop", L, false], ["phone", P, false]]],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, s, sizes] of SHOTS) for (const [size, opts, full] of sizes) {
    const c = await b.newContext(opts); const p = await c.newPage();
    p.on("pageerror", (e) => console.log(name, e.message));
    await p.goto(`file://${DIR}/mockups/job-postings.html?s=${s}`); await p.waitForTimeout(100);
    await p.screenshot({ path: `${DIR}/screenshots/${name}-${size}.png`, fullPage: full });
    await c.close();
  }
  await b.close(); console.log("done");
})();
