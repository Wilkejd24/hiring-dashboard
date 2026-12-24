import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Epic 16 story 2: set the hiring team in role setup, see it on the role page, and a limited role is closed to others. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const ROLE = "Hiring Team Pastor";
const OUTSIDER = "team-outsider@example.org";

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
  // Managers land on Needs you (story 7.6); this spec starts from the Roles list.
  await page.goto("/roles");
}

test("hiring lead and team: set, shown on the role page, and a limited role refuses others, phone included", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  // Added after the first sign-in, which creates the admin only while there are no users.
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(
    `insert into "user" (id, name, email, email_verified, app_role, active, created_at, updated_at, onboarding_level)
     values ($1, 'Olive Outsider', $2, true, 'hiring_manager', true, now(), now(), 'manage') on conflict (email) do nothing`,
    [uuidv7(), OUTSIDER],
  );
  await pool.end();

  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = page.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];

  const form = page.getByTestId("hiring-team-form");
  const limit = form.getByLabel("Only the hiring lead, team and admins can see this role");
  await expect(limit).not.toBeChecked();
  const adminOption = await form.getByLabel("Hiring lead", { exact: true }).locator("option").nth(1).textContent();
  await form.getByLabel("Hiring lead", { exact: true }).selectOption({ index: 1 });
  await limit.check();
  await form.getByRole("button", { name: "Save team" }).click();
  await expect(form.getByRole("status")).toContainText("Saved.");

  await page.goto(`/roles/${roleId}`);
  await expect(page.getByTestId("hiring-team")).toContainText(`Hiring lead: ${adminOption}`);
  await expect(page.getByTestId("hiring-team")).toContainText("Only the hiring team and admins can see this role");

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const other = await phone.newPage();
  await signIn(other, OUTSIDER);
  await expect(other.getByRole("main")).not.toContainText(ROLE);
  await other.goto(`/roles/${roleId}`);
  await expect(other.getByTestId("refused")).toBeVisible();
  await expect(other.getByRole("main")).not.toContainText(ROLE);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/roles/${roleId}/setup?step=1`);
  await expect(form).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await phone.close();
  await context.close();
});
