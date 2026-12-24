import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.11: staff pages follow the device, or the choice in the user menu; everything else stays light. */

const LIGHT = "rgb(247, 242, 235)";
const DARK = "rgb(28, 25, 23)";

async function linksFor(address: string): Promise<string[]> {
  const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
}

async function signIn(page: Page, email: string) {
  const before = (await linksFor(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await linksFor(email)).length).toBeGreaterThan(before);
  await page.goto((await linksFor(email)).at(-1)!);
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Behind everything; a phone shows it when scrolled past the edge. */
const ground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const scheme = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

async function choose(page: Page, name: string) {
  await page.getByTestId("header-menu-button").click();
  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByRole("radio", { name, exact: true }).check();
  await saved;
  await page.keyboard.press("Escape");
}

test("staff pages follow the device or the choice, and public pages and prints stay light", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto("/sign-in");
  const publicGround = await ground(page);
  expect(await scheme(page)).toContain("light");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await ground(page)).toBe(publicGround);
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page, E2E_ADMIN_EMAIL);

  // Nothing chosen: the device decides, and a change there shows at once.
  await page.goto("/");
  expect(await ground(page)).toBe(DARK);
  expect(await page.locator("div.bg-bg").first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DARK);
  expect(await scheme(page)).toBe("dark");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await ground(page)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "dark", media: "print" });
  expect(await ground(page)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "dark", media: "screen" });

  // Light on a dark device: at once, after a move inside the app, and in the server's next HTML.
  await choose(page, "Light");
  expect(await ground(page)).toBe(LIGHT);
  await page.getByRole("complementary").getByRole("link", { name: "Hiring" }).first().click();
  await expect(page).toHaveURL(/\/(today|roles)$/);
  expect(await ground(page)).toBe(LIGHT);
  expect(await (await page.request.get("/")).text()).not.toContain("html:root:root");
  await page.reload();
  expect(await ground(page)).toBe(LIGHT);
  await page.getByTestId("header-menu-button").click();
  await expect(page.getByRole("radio", { name: "Light", exact: true })).toBeChecked();
  await page.keyboard.press("Escape");

  // Dark on a light device; the server's first HTML has it, so nothing flashes.
  await page.emulateMedia({ colorScheme: "light" });
  await choose(page, "Dark");
  expect(await ground(page)).toBe(DARK);
  expect(await (await page.request.get("/")).text()).toContain("@media screen{html:root:root{color-scheme:dark;");
  await page.emulateMedia({ colorScheme: "light", media: "print" });
  expect(await ground(page)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: "light", media: "screen" });
  await page.goto("/jobs");
  expect(await scheme(page)).toContain("light");

  await page.goto("/");
  await choose(page, "Same as my device");
  expect(await ground(page)).toBe(LIGHT);
  await context.close();
});

test("dark pages read, on a laptop and a phone", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  for (const table of ["receipt_settings", "communication_settings"]) {
    await pool.query(`INSERT INTO ${table} (id, open_to) VALUES (1, 'admins') ON CONFLICT (id) DO UPDATE SET open_to = 'admins'`);
  }
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const path of ["/", "/today", "/roles", "/onboarding", "/receipts", "/receipts/spending", "/communications", "/settings"]) {
      await page.goto(path);
      expect(await scheme(page), path).toBe("dark");
      // Parts of Home stream in after the page.
      await expect(page.locator('[aria-label^="Loading"]')).toHaveCount(0);
      await expectNoSeriousA11yIssues(page);
    }
    await page.getByTestId("header-menu-button").click();
    await expect(page.getByTestId("appearance")).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await page.keyboard.press("Escape");
  }
  for (const table of ["receipt_settings", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
  await pool.end();
  await context.close();
});
