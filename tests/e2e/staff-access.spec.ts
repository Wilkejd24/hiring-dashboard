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
  await page.getByRole("button", { name: "Email me a code" }).click();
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

test("someone with every module off sees Home only, on a computer and a phone", async ({ browser }) => {
  test.setTimeout(180_000);
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto("/settings/users");
  await admin.getByRole("link", { name: "Add people" }).click();
  await admin.getByLabel("Name", { exact: true }).first().fill("Stella Staff");
  await admin.getByLabel("Email", { exact: true }).first().fill(STAFF_EMAIL);
  const row = admin.getByTestId("new-person").first();
  // New people start with their own receipts, and view and ask in Communications.
  await expect(row.getByLabel("Hiring")).toHaveValue("staff");
  await expect(row.getByLabel("Receipts")).toHaveValue("own");
  await expect(row.getByLabel("Communications")).toHaveValue("view");
  await row.getByLabel("Receipts").selectOption({ label: "Off" });
  await row.getByLabel("Communications").selectOption({ label: "Off" });
  await admin.getByRole("button", { name: "Add and email 1 person" }).click();
  await expect(admin.getByText("Added Stella Staff. The welcome email is on its way.")).toBeVisible();
  await adminContext.close();

  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page, STAFF_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    // Story 19.26: not while "Getting started" shows.
    if (viewport.width >= 760) {
      await expect(page.getByTestId("getting-started")).toBeVisible();
      await expect(page.getByTestId("home")).not.toContainText("Nothing needs you right now.");
      await page.getByRole("button", { name: "Hide Getting started" }).click();
    }
    await expect(page.getByTestId("home")).toContainText("Nothing needs you right now.");
    if (viewport.width < 760) await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    else await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Home"]);
    await expect(page.getByTestId("home-buttons")).toHaveCount(0);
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
