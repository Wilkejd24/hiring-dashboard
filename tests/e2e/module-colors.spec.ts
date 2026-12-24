import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.5: each module has its color, from the first HTML and on every move between modules. */

const CHARCOAL = "#302F2E";
const HIRING = "#3F6663";
const ONBOARDING = "#80632A";

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    return (await readFile(E2E_EMAIL_FILE, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
      .filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("a sign-in link is on its way");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Read on the body: dialogs, menus and toasts portaled there get the same. */
const accent = (page: Page) => page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--accent").trim().toUpperCase());

test("the color follows the module on a phone, and public pages keep theirs", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  await page.goto("/");
  expect(await accent(page)).toBe(CHARCOAL);
  const bar = page.getByTestId("top-bar-home");
  await expect(bar).toHaveAccessibleName("Staff portal home");

  // Client-side moves: the same document, so a mark left on the window survives.
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Hiring" }).click();
  await expect(bar).toHaveText("Hiring");
  // Story 19.23: the module's own logo, the same one as on Home's tile.
  await expect(bar.locator('[data-logo="hiring"]')).toBeVisible();
  await expect.poll(() => accent(page)).toBe(HIRING);
  await sections.getByRole("link", { name: "Home" }).click();
  await expect.poll(() => accent(page)).toBe(CHARCOAL);
  await sections.getByRole("link", { name: "Onboarding" }).click();
  await expect(bar).toHaveText("Onboarding");
  await expect(bar.locator('[data-logo="onboarding"]')).toBeVisible();
  await expect.poll(() => accent(page)).toBe(ONBOARDING);
  expect(await page.evaluate(() => "stayed" in window)).toBe(true);
  await expectNoSeriousA11yIssues(page);

  // The server's first HTML already has it.
  const html = await (await page.request.get("/today")).text();
  expect(html).toContain(`--accent:${HIRING};`);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/sign-in");
  expect(await accent(visitor)).toBe("#A65A31");
  await context.close();
});

const fill = (page: Page, selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundColor);
const WHITE = "rgb(255, 255, 255)";
const MODULE_PAGES = [
  ["/roles", "rgb(63, 102, 99)"],
  ["/onboarding", "rgb(204, 181, 135)"],
  ["/receipts", "rgb(166, 90, 49)"],
  ["/communications", "rgb(95, 72, 61)"],
] as const;

test("the frame is filled inside a module, Settings is at the top and the + is in the middle (story 19.6)", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  for (const table of ["receipt_settings", "communication_settings"]) {
    await pool.query(`INSERT INTO ${table} (id, open_to) VALUES (1, 'admins') ON CONFLICT (id) DO UPDATE SET open_to = 'admins'`);
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);

  await page.goto("/");
  expect(await fill(page, "aside")).toBe(WHITE);
  for (const [path, color] of MODULE_PAGES) {
    await page.goto(path);
    expect(await fill(page, "aside"), path).toBe(color);
    expect(await fill(page, "[data-testid=header-menu]"), path).toBe(color);
    expect(await fill(page, 'aside a[aria-current="page"]'), path).toBe(WHITE);
    await expectNoSeriousA11yIssues(page);
    // The user menu's popup stays white.
    await page.getByTestId("header-menu-button").click();
    expect(await fill(page, "#header-menu-panel"), path).toBe(WHITE);
    await expectNoSeriousA11yIssues(page);
    await page.keyboard.press("Escape");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, color] of MODULE_PAGES) {
    await page.goto(path);
    expect(await fill(page, "header[data-frame]"), path).toBe(color);
    expect(await fill(page, 'nav[aria-label="Sections"]'), path).toBe(WHITE);
    await expectNoSeriousA11yIssues(page);
  }
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/receipts");
    const bar = page.getByRole("navigation", { name: "Sections" });
    await expect(bar.getByRole("link")).toHaveText(["Home", "Receipts", "Spending", "Mileage"]);
    const plus = (await page.getByRole("button", { name: "Add a receipt or trip" }).boundingBox())!;
    expect(Math.abs(plus.x + plus.width / 2 - width / 2), `+ at ${width}`).toBeLessThanOrEqual(0.5);
    // Nothing in the bar is under the +, and no name in the top bar is cut.
    for (const link of await bar.getByRole("link").all()) {
      const box = (await link.boundingBox())!;
      expect(box.x + box.width <= plus.x + 2 || box.x >= plus.x + plus.width - 2, `tab beside + at ${width}`).toBe(true);
    }
    await page.goto("/communications");
    expect(await page.getByTestId("top-bar-home").locator("span").last().evaluate((el) => el.scrollWidth <= el.clientWidth), `name at ${width}`).toBe(true);
    await expect(bar.getByRole("link")).toHaveText(["Home", "This week", "Calendar", "Requests"]);
  }
  await page.goto("/onboarding");
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(["Home", "New hires", "Checklists", "Good to know"]);
  await page.getByTestId("top-bar-settings").click();
  await expect(page).toHaveURL(/\/settings$/);

  for (const table of ["receipt_settings", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
  await pool.end();
  await context.close();
});

test("on Home a menu button takes its module's color under the mouse, inside a module it only changes shade (story 19.25)", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, colorScheme: "light" });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main" });
  const entry = (name: string) => menu.getByRole("link", { name: new RegExp(`^${name}(,|$)`) });
  const look = (name: string) => entry(name).evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color, getComputedStyle(el.querySelector("svg")!).color]);
  const CLEAR = "rgba(0, 0, 0, 0)";
  const light = { Hiring: ["rgb(63, 102, 99)", WHITE], Onboarding: ["rgb(204, 181, 135)", "rgb(48, 47, 46)"], Settings: ["rgb(90, 86, 83)", WHITE] };
  for (const [name, [bg, on]] of Object.entries(light)) {
    await entry(name).hover();
    await expect.poll(() => look(name), name).toEqual([bg, on, on]);
    for (const other of Object.keys(light)) if (other !== name) await expect.poll(async () => (await look(other))[0], other).toBe(CLEAR);
    await expectNoSeriousA11yIssues(page);
  }
  // The open page keeps its own look, and the keyboard gets the color with the usual ring.
  await entry("Home").hover();
  await expect.poll(async () => (await look("Home"))[1]).toBe(WHITE);
  await expect(entry("Home")).not.toHaveAttribute("data-tint");
  await page.mouse.move(900, 600);
  await entry("Home").focus();
  await page.keyboard.press("Tab");
  await expect(entry("Hiring")).toBeFocused();
  await expect.poll(() => look("Hiring")).toEqual([light.Hiring[0], WHITE, WHITE]);
  expect(await entry("Hiring").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  expect(await entry("Hiring").evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("none");

  await page.goto("/roles");
  await entry("Onboarding").hover();
  await expect.poll(async () => (await look("Onboarding"))[0]).toBe("rgb(52, 84, 79)");
  await expect(menu.locator("[data-tint]")).toHaveCount(0);
  await context.close();
});
