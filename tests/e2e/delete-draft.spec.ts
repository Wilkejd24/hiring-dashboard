import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Deleting a Draft role: from its row on the Roles list (at phone width too) and from its own menu. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hana.draft@example.org";
const LIST_ROLE = "Draft Bell Ringer";
const PAGE_ROLE = "Draft Page Turner";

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

async function newDraft(hm: Page, title: string) {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
}

test("a hiring manager deletes a draft from the Roles list and from the draft's page", async ({ browser }) => {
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
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), "Hana Draft", HM_EMAIL],
    );

    const hm = await (await browser.newContext()).newPage();
    await signIn(hm, HM_EMAIL);
    await newDraft(hm, LIST_ROLE);
    await newDraft(hm, PAGE_ROLE);
    const pageRoleUrl = hm.url();

    // From the list, on a phone.
    await hm.setViewportSize({ width: 390, height: 844 });
    await hm.goto("/roles");
    const row = hm.getByTestId("role-row").filter({ hasText: LIST_ROLE });
    const control = row.getByRole("button", { name: `Delete draft ${LIST_ROLE}` });
    const box = (await control.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await control.click();
    const dialog = hm.getByRole("dialog", { name: "Delete draft" });
    await expect(dialog).toContainText(`Delete the draft "${LIST_ROLE}"? This can't be undone.`);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(row).toBeVisible();
    await control.click();
    await dialog.getByRole("button", { name: "Delete draft" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Draft deleted");
    await expect(row).toHaveCount(0);
    await expect(hm.getByTestId("role-row").filter({ hasText: PAGE_ROLE })).toBeVisible();

    // From the draft's own menu, on a computer.
    await hm.setViewportSize({ width: 1280, height: 800 });
    await hm.goto(pageRoleUrl);
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Delete draft…" }).click();
    await dialog.getByRole("button", { name: "Delete draft" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Draft deleted");
    await expect(hm).toHaveURL(/\/roles$/);
    await expect(hm.getByTestId("role-row").filter({ hasText: PAGE_ROLE })).toHaveCount(0);
    expect((await pool.query(`SELECT 1 FROM role WHERE title = ANY($1)`, [[LIST_ROLE, PAGE_ROLE]])).rowCount).toBe(0);
  } finally {
    await pool.end();
  }
});
