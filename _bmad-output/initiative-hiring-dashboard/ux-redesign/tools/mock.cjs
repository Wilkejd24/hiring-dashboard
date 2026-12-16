const { chromium } = require("playwright");
const path = require("path");
const DIR = path.resolve("_bmad-output/initiative-hiring-dashboard/ux-redesign");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const names = { a: "a-clear-sidebar", b: "b-quiet-workspace", c: "c-warm-modern" };
  for (const d of (process.env.DS || "abc").split("")) for (const s of ["needs", "role", "profile"]) for (const [size, opts] of [["laptop", { viewport: { width: 1280, height: 800 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const c = await b.newContext(opts); const p = await c.newPage();
    const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.goto(`file://${DIR}/mockups/redesign.html?d=${d}&s=${s}`); await p.waitForTimeout(150);
    const n = { needs: "1-needs-you", role: "2-role-candidates", profile: "3-candidate-profile" }[s];
    await p.screenshot({ path: `${DIR}/directions/${names[d]}/${n}-${size}.png`, fullPage: size === "laptop" ? false : false });
    if (errs.length) console.log(d, s, errs);
    await c.close();
  }
  await b.close(); console.log("done");
})();
