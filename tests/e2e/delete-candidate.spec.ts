import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 6.11 part 2 (E06-REQ-34, 37): the hiring manager sees no Delete
 * permanently; an admin types the candidate's name in the dialog (Delete stays
 * disabled until it matches) and the candidate is gone from the role and the database.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hana.delete@example.org";
const ROLE = "Delete Bell Choir Director";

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

async function addCandidate(hm: Page, roleUrl: string, name: string, email: string) {
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Email address").fill(email);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name, level: 1 })).toBeVisible();
  return hm.url();
}

test("an admin deletes a candidate permanently after typing their name; the hiring manager can't", async ({ browser }) => {
  test.setTimeout(240_000);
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
      [uuidv7(), "Hana Delete", HM_EMAIL],
    );

    const hm = await (await browser.newContext()).newPage();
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
    await addCandidate(hm, roleUrl, "Kim Stays", "kim.delete@example.org");
    const spamUrl = await addCandidate(hm, roleUrl, "Spam Bot", "spam.delete@example.org");
    // E06-REQ-37: the hiring manager may archive but not delete.
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await expect(hm.getByRole("menuitem", { name: "Archive…" })).toBeVisible();
    await expect(hm.getByRole("menuitem", { name: "Delete permanently…" })).toHaveCount(0);
    await hm.keyboard.press("Escape");
    const personId = (await pool.query(`SELECT id FROM person WHERE email = $1`, ["spam.delete@example.org"])).rows[0].id as string;

    const admin = await (await browser.newContext()).newPage();
    await signIn(admin, E2E_ADMIN_EMAIL);
    await admin.goto(spamUrl);
    await admin.getByRole("button", { name: "More", exact: true }).click();
    // E07-REQ-14: the danger group is last, below a divider.
    const items = admin.getByTestId("more-menu").getByRole("menuitem");
    await expect(items.nth((await items.count()) - 2)).toHaveText("Archive…");
    await expect(items.last()).toHaveText("Delete permanently…");
    await expect(admin.getByTestId("more-divider")).toBeVisible();
    // An archived profile keeps Delete permanently… for an admin (archive a mistake, then delete it).
    await admin.getByRole("menuitem", { name: "Archive…" }).click();
    await admin.getByTestId("archive-dialog").getByRole("button", { name: "Archive", exact: true }).click();
    await expect(admin.getByTestId("archived-banner")).toBeVisible();
    await admin.getByRole("button", { name: "More", exact: true }).click();
    await expect(admin.getByRole("menuitem", { name: "Archive…" })).toHaveCount(0);
    await admin.getByRole("menuitem", { name: "Delete permanently…" }).click();
    const dialog = admin.getByTestId("delete-dialog");
    await expect(dialog).toContainText("can't be undone");
    await expect(dialog).toContainText("Nobody is notified, and any upcoming interview is removed from Google Calendar.");
    const confirm = dialog.getByTestId("delete-confirm");
    // E07-REQ-15: Clay with white bold text.
    await expect(confirm).toHaveCSS("background-color", "rgb(153, 64, 47)");
    await expect(confirm).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type Spam Bot to confirm").fill("Spam");
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type Spam Bot to confirm").fill("spam bot");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(admin).toHaveURL(new RegExp(`${roleUrl.split("/").at(-1)}\\?deleted=1$`));
    await expect(admin.getByTestId("deleted-notice")).toHaveText("The candidate was deleted permanently.");
    const rows = admin.getByTestId("candidate-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Kim Stays");
    expect((await pool.query(`SELECT 1 FROM person WHERE id = $1`, [personId])).rowCount).toBe(0);
    const [event] = (await pool.query(`SELECT outcome, details FROM audit_event WHERE action = 'candidate.deleted' AND record_id = $1`, [personId])).rows;
    expect(event.outcome).toBe("allowed");
    expect(JSON.stringify(event.details)).not.toContain("Spam");

    // The deleted profile's address now says it isn't available.
    await admin.goto(spamUrl);
    await expect(admin.getByText("This candidate isn't available.")).toBeVisible();
  } finally {
    await pool.end();
  }
});
