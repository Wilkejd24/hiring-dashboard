const { chromium } = require("playwright");
const fs = require("fs");
const BASE = "http://localhost:3000";
const OUT = process.env.OUT;
const Y = "01a27c9e-899d-7326-abeb-cfd400e0cea4", OFF = "01a27c9e-89c7-7772-a72c-176ed0ec1521";
const HANNAH = "01a27c9e-8a46-7311-8c0e-b8e2cce44fc4", FIONA = "01a27c9e-8aa8-7230-81be-1bb1c347df05", PRIYA = "01a27c9e-89fc-76b4-a10f-2c3774514388";
const emails = () => { try { return fs.readFileSync(".data/emails.jsonl", "utf8").split("\n").filter(Boolean).map(JSON.parse); } catch { return []; } };
async function signIn(browser) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const n = emails().length;
  await p.goto(BASE + "/sign-in");
  await p.getByLabel("Church email address").fill("hm@example.org");
  await p.getByRole("button", { name: "Email me a sign-in link" }).click();
  for (let i = 0; i < 50 && emails().length <= n; i++) await p.waitForTimeout(200);
  const link = emails().at(-1).text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)[0];
  await p.goto(link);
  await ctx.storageState({ path: ".data/seed/state.json" });
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  if (!fs.existsSync(".data/seed/state.json")) await signIn(browser);
  const sizes = [["laptop", { viewport: { width: 1280, height: 800 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]];
  const steps = [
    ["01-sign-in", async (p) => p.goto(BASE + "/sign-in"), false],
    ["02-needs-you", async (p) => p.goto(BASE + "/")],
    ["03-roles", async (p) => p.goto(BASE + "/roles")],
    ["04-role-page", async (p) => p.goto(`${BASE}/roles/${Y}`)],
    ["05-profile-overview", async (p) => p.goto(`${BASE}/roles/${Y}/applications/${HANNAH}`)],
    ["06-profile-application", async (p) => { await p.goto(`${BASE}/roles/${Y}/applications/${HANNAH}`); await p.getByRole("tab", { name: /^Application/ }).click(); }],
    ["07-profile-activity", async (p) => { await p.goto(`${BASE}/roles/${Y}/applications/${HANNAH}`); await p.getByRole("tab", { name: /^Activity/ }).click(); }],
    ["08-move-dialog", async (p) => { await p.goto(`${BASE}/roles/${Y}/applications/${PRIYA}`); await p.getByRole("button", { name: "Move ▾" }).click(); await p.waitForTimeout(300); await p.getByRole("menuitem", { name: /^Committee review/ }).click(); }, true, false],
    ["09-decline-dialog", async (p) => { await p.goto(`${BASE}/roles/${Y}/applications/${PRIYA}`); await p.getByRole("button", { name: "Move ▾" }).click(); await p.getByRole("menuitem", { name: "Decline…" }).click(); }, true, false],
    ["10-hire-dialog", async (p) => { await p.goto(`${BASE}/roles/${Y}/applications/${HANNAH}`); await p.getByRole("button", { name: "Move ▾" }).click(); await p.getByRole("menuitem", { name: "Record hire…" }).click(); }, true, false],
    ["11-settings", async (p) => p.goto(BASE + "/settings")],
    ["12-hired-profile", async (p) => p.goto(`${BASE}/roles/${OFF}/applications/${FIONA}`)],
    ["13-apply-page", async (p) => p.goto(`${BASE}/jobs/${Y}`), false],
    ["14-jobs-list", async (p) => p.goto(`${BASE}/jobs`), false],
  ];
  for (const [size, opts] of sizes) {
    const staff = await browser.newContext({ ...opts, storageState: ".data/seed/state.json" });
    const anon = await browser.newContext(opts);
    for (const [name, go, needsAuth = true, full = true] of steps) {
      const p = await (needsAuth ? staff : anon).newPage(); p.setDefaultTimeout(8000);
      try { await go(p); await p.waitForLoadState("load"); await p.waitForTimeout(900);
        await p.screenshot({ path: `${OUT}/${name}-${size}.jpg`, type: "jpeg", quality: 72, fullPage: full });
        console.log("ok", name, size);
      } catch (e) { console.log("FAIL", name, size, e.message.split("\n")[0]); await p.screenshot({ path: `${OUT}/${name}-${size}-FAIL.jpg`, type: "jpeg", quality: 60 }); }
      await p.close();
    }
    await staff.close(); await anon.close();
  }
  await browser.close();
})();
