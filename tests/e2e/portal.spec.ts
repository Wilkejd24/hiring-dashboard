import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.3: an admin puts links and a notice on the portal home; a Staff person finds them. Every person is made up. */

const STAFF_EMAIL = "lee.links.e2e@example.org";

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
  await page.getByRole("button", { name: "Email me a code" }).click();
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

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("an admin keeps the links and notice, and Staff see them on Home", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`DELETE FROM portal_link`);
  await pool.query(`DELETE FROM portal_notice`);
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Lee Links', $2, true, 'staff', true) ON CONFLICT (email) DO NOTHING`, [uuidv7(), STAFF_EMAIL]);
  await pool.end();

  await admin.goto("/settings/home");
  await expect(admin.getByRole("heading", { name: "Home page", level: 1 })).toBeVisible();
  await expectNoSeriousA11yIssues(admin);

  const dialog = admin.getByTestId("portal-link-dialog");
  const guides = admin.getByTestId("portal-links-guide");
  for (const name of ["Promotion guide", "Brand resources"]) {
    await guides.getByRole("button", { name: "Add link" }).click();
    await dialog.getByLabel("Name").fill(name);
    // Anything but https is refused by the server, and what was typed stays.
    await dialog.getByLabel("Web address").fill("http://example.org/guide");
    await dialog.getByRole("button", { name: "Save link" }).click();
    await expect(dialog).toContainText("starts with https://");
    await expect(dialog.getByLabel("Name")).toHaveValue(name);
    await dialog.getByLabel("Web address").fill("https://example.org/guide");
    await dialog.getByRole("radio", { name: "Book" }).check();
    await expectNoSeriousA11yIssues(admin, { include: ["[data-testid=portal-link-dialog]"] });
    await dialog.getByRole("button", { name: "Save link" }).click();
    await expect(dialog).toBeHidden();
  }
  await guides.getByRole("button", { name: "Move Brand resources up" }).click();
  await expect(guides.getByTestId("portal-link-row").first()).toContainText("Brand resources");

  await guides.getByRole("button", { name: "Edit Promotion guide" }).click();
  await dialog.getByLabel("Short line (optional)").fill("What gets promoted, where and when");
  await dialog.getByRole("button", { name: "Save link" }).click();
  await expect(dialog).toBeHidden();

  await admin.getByTestId("portal-links-button").getByRole("button", { name: "Add link" }).click();
  await dialog.getByLabel("Name").fill("Receipts");
  await dialog.getByLabel("Web address").fill("https://example.org/receipts");
  await dialog.getByRole("button", { name: "Save link" }).click();
  await expect(dialog).toBeHidden();

  const notice = admin.getByTestId("portal-notice-settings");
  await notice.getByLabel("Title").fill("Office closed Monday");
  await notice.getByRole("button", { name: "Save notice" }).click();
  await expect(notice.getByRole("button", { name: "Remove notice" })).toBeVisible();

  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page, STAFF_EMAIL);
    await expect(page.getByTestId("home-notice")).toContainText("Office closed Monday");
    // Story 19.26: nothing needs them, so Home says it, under the notice and above the links; not while "Getting started" shows.
    if (await page.getByTestId("getting-started").isVisible()) {
      await expect(page.getByTestId("home")).not.toContainText("Nothing needs you right now.");
      await page.getByRole("button", { name: "Hide Getting started" }).click();
    }
    await expect(page.getByTestId("home").getByText("Nothing needs you right now.")).toHaveCount(1);
    await expect(page.getByTestId("home-guides").getByRole("link")).toHaveText(["Brand resources (opens in a new tab)", "Promotion guide (opens in a new tab)"]);
    await expect(page.getByTestId("home-tools")).toHaveCount(0);
    const receipts = page.getByRole("link", { name: "Receipts (opens in a new tab)" });
    await expect(receipts).toHaveAttribute("target", "_blank");
    await expect(receipts).toHaveAttribute("rel", "noopener noreferrer");
    await expectNoSeriousA11yIssues(page);
    expect(await noHorizontalScroll(page)).toBe(true);
    await context.close();
  }

  // Removing everything leaves no empty section behind.
  admin.on("dialog", (d) => void d.accept());
  await notice.getByRole("button", { name: "Remove notice" }).click();
  await expect(notice.getByRole("button", { name: "Remove notice" })).toHaveCount(0);
  for (const name of ["Brand resources", "Promotion guide", "Receipts"]) {
    await admin.getByRole("button", { name: `Remove ${name}` }).click();
    await expect(admin.getByRole("button", { name: `Remove ${name}` })).toHaveCount(0);
  }
  await admin.goto("/");
  await expect(admin.getByTestId("home")).toBeVisible();
  await expect(admin.getByTestId("home-notice")).toHaveCount(0);
  await expect(admin.getByTestId("home-guides")).toHaveCount(0);
  await adminContext.close();
});
