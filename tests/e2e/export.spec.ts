import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 6.8 (E06-REQ-16, 20): the hiring manager clicks "Download record
 * (ZIP)" on a candidate's profile and a ZIP download starts; the export is
 * recorded once. The Records page explains exports; only an admin sees and
 * uses "Download everything (ZIP)" (story 6.9).
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "erin.export@example.org";
const ROLE = "Export Choir Director";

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

test("hiring manager downloads a candidate's record as a ZIP from the profile; an admin downloads everything", async ({ browser }) => {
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
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Erin Export', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );

    const context = await browser.newContext({ acceptDownloads: true });
    const hm = await context.newPage();
    await signIn(hm, HM_EMAIL);
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/setup$/);
    const roleUrl = hm.url().replace(/\/setup$/, "");
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "+ Add candidate" }).click();
    const add = hm.getByTestId("add-candidate-dialog");
    await add.getByLabel("Name").fill("Pat Export");
    await add.getByLabel("Email address").fill(`pat.export.${Date.now()}@example.org`);
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: "Pat Export", level: 1 })).toBeVisible();

    const downloading = hm.waitForEvent("download");
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await hm.getByRole("menuitem", { name: "Download record (ZIP)" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^candidate-[0-9a-f]{8}-\d{4}-\d{2}-\d{2}\.zip$/);
    const bytes = await readFile(await download.path());
    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");

    const events = await pool.query(
      `SELECT details FROM audit_event e JOIN "user" u ON u.id = e.actor_user_id WHERE u.email = $1 AND e.action = 'record.exported' AND e.outcome = 'allowed'`,
      [HM_EMAIL],
    );
    expect(events.rows.at(-1)?.details).toMatchObject({ scope: "candidate", applicationCount: 1, documentCount: 0 });

    await hm.goto("/settings/records");
    await expect(hm.getByTestId("export-help")).toContainText("Download record (ZIP)");
    // Story 6.9: the whole-system export is the admins' only.
    await expect(hm.getByTestId("export-system")).toHaveCount(0);
    await context.close();

    const adminContext = await browser.newContext({ acceptDownloads: true });
    const admin = await adminContext.newPage();
    await signIn(admin, E2E_ADMIN_EMAIL);
    await admin.goto("/settings/records");
    const systemDownload = admin.waitForEvent("download");
    await admin.getByRole("link", { name: "Download everything (ZIP)" }).click();
    expect((await systemDownload).suggestedFilename()).toMatch(/^hiring-dashboard-export-\d{4}-\d{2}-\d{2}\.zip$/);
    await adminContext.close();
  } finally {
    await pool.end();
  }
});
