// Screenshots of job-listings.html at 1280 and 390 wide. Run from the repo root:
//   node _bmad-output/initiative-hiring-dashboard/tickets/epic-job-listings/ux-job-listings/mockups/shots.cjs
const { chromium } = require("playwright");
const path = require("path");
const DIR = path.resolve(__dirname, "..");
const SHOTS = [
  ["01-list", "list", true, true], ["02-list-filtered", "filtered&open=1", true, true], ["03-list-empty", "empty", true, true],
  ["04-job", "job", true, true], ["05-job-form-errors", "job-errors", false, true],
  ["06-app-sidebar-and-roles", "app-sidebar", true, true], ["07-app-role-view-posting", "app-role&copied=1", true, true], ["08-app-phone-menu", "app-menu", false, true],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, s, laptop, phone] of SHOTS) for (const [size, opts, want] of [
    ["laptop", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, laptop],
    ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, phone],
  ]) {
    if (!want) continue;
    const c = await b.newContext(opts); const p = await c.newPage();
    p.on("pageerror", (e) => console.log(name, e.message));
    await p.goto(`file://${DIR}/mockups/job-listings.html?s=${s}`); await p.waitForTimeout(100);
    const full = !s.startsWith("app") && !s.startsWith("job-errors");
    await p.screenshot({ path: `${DIR}/screenshots/${name}-${size}.png`, fullPage: full });
    await c.close();
  }
  await b.close(); console.log("done");
})();
