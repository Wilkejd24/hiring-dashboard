import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.1: a Staff person signs in, gets the plain home and nothing of hiring. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const REFUSED = "You do not have permission to see this page.";
const STAFF_EMAIL = "stella.staff@example.org";

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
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
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Everything a person can read or hear on the page: the title, the text and the labels. */
const chromeText = (page: Page) =>
  page.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"))].join("\n"));

test("Add user starts on Staff; a Staff person sees Home only, on a computer and a phone", async ({ browser }) => {
  test.setTimeout(180_000);
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto("/settings/users");
  await expect(admin.getByLabel("App role")).toHaveValue("staff");
  await expect(admin.getByTestId("role-summaries").first()).toContainText("Nothing else about hiring");
  await admin.getByLabel("Email address").fill(STAFF_EMAIL);
  await admin.getByLabel("Name (optional)").fill("Stella Staff");
  await admin.getByRole("button", { name: "Add and email" }).click();
  await expect(admin.getByTestId("user-row").filter({ hasText: STAFF_EMAIL })).toContainText("Staff");
  await adminContext.close();

  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page, STAFF_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("home")).toContainText("Nothing needs you right now.");
    if (viewport.width < 760) await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    else await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Home"]);
    await expect(page.getByTestId("home-tile")).toHaveCount(0);
    await expect(page.getByRole("search")).toHaveCount(0);
    await page.getByTestId("header-menu-button").click();
    await expect(page.getByTestId("header-menu")).toContainText("Sign out");
    await expect(page.getByText("Email alerts")).toHaveCount(0);
    expect(await chromeText(page)).not.toMatch(/hiring/i);

    for (const path of ["/today", "/roles", "/search?q=sam", "/alerts", "/my-calendar", "/settings"]) {
      await page.goto(path);
      await expect(page.getByText(REFUSED)).toBeVisible();
      expect(await chromeText(page)).not.toMatch(/hiring/i);
    }
    await context.close();
  }
});
