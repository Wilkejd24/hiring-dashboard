import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 16.8: keep a person in mind, then add them to another role from the list and from their profile. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "kit.keep@example.org";
const HM_NAME = "Kit Keep";
const FIRST = "Keep Organ Scholar";
const SECOND = "Keep Choir Director";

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

async function openNewRole(page: Page, title: string) {
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(title);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const url = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  return url;
}

test("a person is kept in mind and added to a second role from the list", async ({ browser }) => {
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
    const first = await openNewRole(page, FIRST);
    await openNewRole(page, SECOND);
    await page.goto(first);
    await addCandidate(page, "Mina Keep", "mina.keep@example.org");

    await page.getByTestId("profile-header").getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("more-keep").click();
    await page.getByTestId("keep-dialog").getByLabel("Note").fill("Strong with volunteers");
    await page.getByTestId("keep-dialog").getByRole("button", { name: "Keep in mind" }).click();
    await expect(page.getByTestId("profile-kept")).toContainText("Strong with volunteers");

    await page.goto("/roles");
    await page.getByRole("link", { name: "Keep in mind", exact: true }).click();
    const row = page.getByTestId("kept-row").filter({ hasText: "Mina Keep" });
    await expect(row.getByTestId("kept-fate")).toContainText("No deletion date yet");
    await page.getByLabel("Search the list").fill("nobody at all");
    await expect(row).toHaveCount(0);
    await page.getByLabel("Search the list").fill("volunteers");

    await row.getByRole("button", { name: "Add to a role" }).click();
    const add = page.getByTestId("add-to-role-dialog");
    await add.getByLabel("Role").selectOption({ label: SECOND });
    await add.getByLabel("Why").fill("Would suit this one");
    await add.getByLabel("Also end this application").check();
    await add.getByRole("button", { name: "Add to role" }).click();
    await expect(page.getByRole("link", { name: SECOND, exact: true })).toBeVisible();
    await expect(page.getByTestId("profile-kept")).toBeVisible();

    // On a phone: the same dialog from the profile names the role they are already in, without overflowing.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("profile-header").getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("more-add-to-role").click();
    await expect(add.getByTestId("add-to-role-already")).toContainText(FIRST);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await pool.end();
  }
});
