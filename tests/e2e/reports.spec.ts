import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 16.10: the reports page counts candidates, filters by role and fits a phone. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "rae.report@example.org";
const HM_NAME = "Rae Report";
const ROLE = "Report Sound Engineer";

type Captured = { to: string; subject: string; text: string; html: string; replyTo?: string; idempotencyKey?: string };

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function addCandidate(page: Page, name: string, email?: string) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  if (email) await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

test("reports count candidates by role and stage, with no names, on a phone too", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");

    const page = await (await browser.newContext()).newPage();
    await signIn(page, HM_EMAIL);
    await page.getByRole("button", { name: "+ New role" }).click();
    await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/setup$/);
    const roleUrl = page.url().replace(/\/setup$/, "");
    await page.getByRole("button", { name: "Role menu" }).click();
    await page.getByRole("menuitem", { name: "Open role…" }).click();
    await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(page.getByTestId("role-status").first()).toHaveText("Open");
    await page.goto(roleUrl);
    await addCandidate(page, "Nia Report");

    await page.goto("/roles");
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await page.getByLabel("Role").selectOption({ label: ROLE });
    await page.getByRole("button", { name: "Show" }).click();
    await expect(page).toHaveURL(/role=/);
    await expect(page.getByTestId("report-sources")).toContainText("Not recorded");
    await expect(page.getByTestId("report-stages").locator("tbody tr")).toHaveCount(1);
    await expect(page.getByTestId("report-period")).toContainText("records still on file");
    await expect(page.locator("main")).not.toContainText("Nia Report");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId("report-stages")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await pool.end();
  }
});
