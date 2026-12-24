import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";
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
  await expect.poll(() => accent(page)).toBe(HIRING);
  await sections.getByRole("link", { name: "Home" }).click();
  await expect.poll(() => accent(page)).toBe(CHARCOAL);
  await sections.getByRole("link", { name: "Onboarding" }).click();
  await expect(bar).toHaveText("Onboarding");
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
