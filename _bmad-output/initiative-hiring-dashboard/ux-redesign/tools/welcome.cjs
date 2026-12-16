const { chromium } = require("playwright");
const fs = require("fs");
const BASE = "http://localhost:3000", OUT = process.env.OUT;
const emails = () => { try { return fs.readFileSync(".data/emails.jsonl", "utf8").split("\n").filter(Boolean).map(JSON.parse); } catch { return []; } };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
  const c = await b.newContext({ storageState: ".data/seed/state.json", viewport: { width: 1280, height: 800 } });
  const hm = await c.newPage(); hm.setDefaultTimeout(8000);
  await hm.goto(`${BASE}/roles/01a27c9e-89c7-7772-a72c-176ed0ec1521/applications/01a27c9e-8aa8-7230-81be-1bb1c347df05`);
  await hm.waitForTimeout(1000);
  try { const s = hm.getByTestId("onboarding-section"); await s.getByRole("button", { name: "Start onboarding…" }).click(); await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click(); await hm.waitForTimeout(1200);} catch (e) { console.log("start", e.message.split("\n")[0]); }
  const ed = hm.getByTestId("welcome-editor");
  await ed.getByRole("button", { name: "Welcome details…" }).click();
  const d = hm.locator("[data-testid=welcome-dialog][open]");
  await d.getByLabel("Arrival time").fill("08:30");
  await d.getByLabel("Place").fill("Church office, east entrance");
  await d.getByLabel("What to bring").fill("A photo ID");
  await d.getByRole("button", { name: "Save" }).click(); await hm.waitForTimeout(1000);
  const n = emails().length;
  await ed.getByRole("button", { name: "Send welcome…" }).click();
  await hm.locator("[data-testid=welcome-send-dialog][open]").getByRole("button", { name: "Send welcome" }).click();
  for (let i = 0; i < 60 && emails().length <= n; i++) await hm.waitForTimeout(250);
  const link = emails().filter(m => m.to.startsWith("fiona")).at(-1).text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}/)[0];
  for (const [size, opts] of [["laptop", { viewport: { width: 1280, height: 800 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const p = await (await b.newContext(opts)).newPage();
    await p.goto(link); await p.waitForTimeout(1200);
    await p.screenshot({ path: `${OUT}/15-welcome-${size}.jpg`, type: "jpeg", quality: 72, fullPage: true });
  }
  await b.close(); console.log("done");
})().catch(e => { console.log("ERR", e.message); process.exit(1); });
