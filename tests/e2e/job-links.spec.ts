import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "jobs.manager@example.org";

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured)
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
  await page.goto("/roles");
}

async function newDraftRole(page: Page, title: string): Promise<string> {
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = page.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  return page.url().match(/roles\/([0-9a-f-]+)\//)![1]!;
}

test("staff open the job listings from the app and open or copy a role's posting", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Jo Manager", HM_EMAIL],
  );

  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  await signIn(page, HM_EMAIL);

  // E11-REQ-01, 03 at 1280: sidebar and Roles header links open /jobs in a new tab.
  await page.setViewportSize({ width: 1280, height: 800 });
  const sidebarLink = page.getByRole("complementary").getByRole("link", { name: "View job listings (opens in a new tab)" });
  await expect(sidebarLink).toHaveAttribute("href", "/jobs");
  await expect(sidebarLink).toHaveAttribute("target", "_blank");
  await expect(sidebarLink).toHaveAttribute("rel", /noopener/);
  await expect(sidebarLink).not.toHaveAttribute("aria-current", /.+/);
  const pageLink = page.getByRole("main").getByRole("link", { name: "View job listings (opens in a new tab)" });
  await expect(pageLink).toHaveAttribute("href", "/jobs");
  await expect(pageLink).toHaveAttribute("target", "_blank");
  await sidebarLink.focus();
  await expect(sidebarLink).toBeFocused();

  // E11-REQ-02: the user menu shows it on phones only.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole("main").getByRole("link", { name: "View job listings (opens in a new tab)" })).toBeVisible();
  await page.getByTestId("header-menu-button").click();
  const menuLink = page.getByTestId("header-menu").getByRole("link", { name: "View job listings (opens in a new tab)" });
  await expect(menuLink).toBeVisible();
  await expect(menuLink).toHaveAttribute("href", "/jobs");
  await expect(menuLink).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByTestId("header-menu-button").click();
  await expect(page.getByTestId("header-menu").getByRole("link", { name: "View job listings (opens in a new tab)" })).toBeHidden();
  await page.keyboard.press("Escape");

  // Roles page axe at both widths.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/roles");
    await expectNoSeriousA11yIssues(page);
  }

  // E11-REQ-04: a listed role shows both buttons; other states show neither.
  const roleId = await newDraftRole(page, "Worship Leader");
  await page.setViewportSize({ width: 1280, height: 800 });
  const rolePage = `/roles/${roleId}`;
  const posting = page.getByRole("link", { name: "View posting (opens in a new tab)" });
  const copy = page.getByRole("button", { name: /^(Copy link|Copied)$/ });
  const hidden = async () => {
    await page.goto(rolePage);
    await expect(page.getByRole("heading", { name: "Worship Leader", level: 1 })).toBeVisible();
    await expect(posting).toHaveCount(0);
    await expect(copy).toHaveCount(0);
  };
  await hidden(); // Draft
  await pool.query(`UPDATE role SET status = 'open', takes_applications = false WHERE id = $1`, [roleId]);
  await hidden(); // Open, offline
  await pool.query(`UPDATE role SET status = 'on_hold', takes_applications = true WHERE id = $1`, [roleId]);
  await hidden(); // On hold
  await pool.query(`UPDATE role SET status = 'open', takes_applications = true WHERE id = $1`, [roleId]);
  await page.goto(rolePage);
  await expect(posting).toHaveAttribute("href", `/jobs/${roleId}`);
  await expect(posting).toHaveAttribute("target", "_blank");
  await expect(posting).toHaveAttribute("rel", /noopener/);
  await page.getByRole("button", { name: "Role menu" }).click();
  await expect(page.getByRole("menuitem", { name: "View public page" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await copy.click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(page.getByTestId("saved-message")).toHaveText("Link copied");
  const origin = new URL(page.url()).origin;
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/jobs/${roleId}`);
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible({ timeout: 8_000 });

  // Keyboard: Tab reaches the posting link with a visible focus ring; Enter on Copy link works.
  await posting.focus();
  await expect(posting).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();

  // Fallback dialog when the clipboard call throws.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) }, configurable: true });
  });
  await page.goto(rolePage);
  await page.getByRole("button", { name: "Copy link" }).click();
  const dialog = page.getByRole("dialog", { name: "Copy this link" });
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole("textbox");
  await expect(field).toHaveValue(`${origin}/jobs/${roleId}`);
  await expect(field).toHaveAttribute("readonly", "");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // axe on the listed role page at both widths.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(rolePage);
    await expectNoSeriousA11yIssues(page);
  }

  await context.close();
  await pool.end();
});
