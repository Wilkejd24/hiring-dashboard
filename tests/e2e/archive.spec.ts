import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 6.11 part 1 (E06-REQ-28..31): the hiring manager archives a candidate
 * added by mistake from the profile; they leave the role list and the roles
 * home count; the Archived filter lists them; their profile opened from there
 * shows the Archived banner; Unarchive brings them back.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hana.archive@example.org";
const ROLE = "Archive Choir Director";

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

test("hiring manager archives a candidate, finds them under Archived, and unarchives them", async ({ browser }) => {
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
      [uuidv7(), "Hana Archive", HM_EMAIL],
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

    await addCandidate(hm, roleUrl, "Kim Keeper", "kim.archive@example.org");
    const spamUrl = await addCandidate(hm, roleUrl, "Spam Sender", "spam.archive@example.org");

    // E06-REQ-28: archive from the profile, with a confirmation.
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await hm.getByRole("menuitem", { name: "Archive…" }).click();
    const dialog = hm.getByTestId("archive-dialog");
    await expect(dialog).toContainText("Nothing is deleted");
    await dialog.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Spam Sender archived.");
    await expect(hm.getByTestId("archived-banner")).toContainText("Archived.");
    await expect(hm.getByTestId("archived-banner")).toContainText("by Hana Archive");
    // E07-REQ-16: read-only; no Archive… in More, no write controls, a plain statement of why.
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await expect(hm.getByRole("menuitem", { name: "Archive…" })).toHaveCount(0);
    await hm.keyboard.press("Escape");
    await expect(hm.getByTestId("archived-banner")).toContainText("Read-only until you unarchive");
    await expect(hm.getByRole("button", { name: "Note", exact: true })).toHaveCount(0);
    await expect(hm.getByRole("button", { name: "Message", exact: true })).toHaveCount(0);
    await expect(hm.getByRole("button", { name: /Upload|Write|Record vote|Add feedback/ })).toHaveCount(0);
    // Full review 7: moves and messages wait for Unarchive.
    await expect(hm.getByRole("button", { name: "Move ▾", exact: true })).toHaveCount(0);

    // Gone from the role list (Active and All) and the roles home count.
    await hm.goto(roleUrl);
    const rows = hm.getByTestId("candidate-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Kim Keeper");
    await hm.goto(`${roleUrl}?chip=all`);
    await expect(rows).toHaveCount(1);
    await hm.goto("/roles");
    await expect(hm.getByTestId("role-row").filter({ hasText: ROLE }).getByTestId("role-row-count")).toContainText("1 active");

    // E06-REQ-29, 30: the Archived filter lists them; the profile opens with the banner.
    await hm.goto(roleUrl);
    const archivedChip = hm.getByTestId("stage-chip").filter({ hasText: "Archived" });
    await hm.getByTestId("showing-summary").click();
    await expect(archivedChip).toContainText("1");
    await archivedChip.click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Spam Sender");
    await rows.first().getByRole("link", { name: "Spam Sender" }).click();
    await expect(hm).toHaveURL(`${spamUrl}?chip=archived`);
    await expect(hm.getByTestId("archived-banner")).toBeVisible();

    // E06-REQ-31: Unarchive brings them back.
    await hm.getByTestId("archived-banner").getByRole("button", { name: "Unarchive" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Spam Sender unarchived.");
    await expect(hm.getByTestId("archived-banner")).toHaveCount(0);
    await expect(hm.getByRole("button", { name: "Move ▾", exact: true })).toBeVisible();
    await hm.goto(roleUrl);
    await expect(rows).toHaveCount(2);
    await expect(hm.getByTestId("stage-chip").filter({ hasText: "Archived" })).toHaveCount(0);
  } finally {
    await pool.end();
  }
});
