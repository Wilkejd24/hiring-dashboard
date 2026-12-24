import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Epic 8 story 8.2 (E08-REQ-10, 11, 13): a Hired application has no purge date and says
 * "Kept: hired (pending the employment lawyer)" on its records section and on Settings → Records;
 * a declined one in the same role keeps its date.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hedy.hired@example.org";
const ROLE = "Hired Records Organist";
const LABEL = "Kept: hired (pending the employment lawyer)";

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

async function openRecords(page: Page) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Records and legal hold" }).click();
}

test("a hired candidate shows 'Kept: hired' with no purge date; a declined one in the same role keeps its date", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    if ((await pool.query(`SELECT 1 FROM "user"`)).rowCount === 0) {
      const setup = await browser.newPage();
      await setup.goto("/sign-in");
      await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
      await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
      await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
      await setup.close();
      await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    }
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Hedy Hired', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );

    const hm = await (await browser.newContext()).newPage();
    await signIn(hm, HM_EMAIL);
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/setup$/);
    const roleUrl = hm.url().replace(/\/setup$/, "");
    const roleId = roleUrl.split("/").at(-1)!;
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

    const halUrl = await addCandidate(hm, roleUrl, "Hal Hired", "hal.hired.e2e@example.org");
    const danaUrl = await addCandidate(hm, roleUrl, "Dana Declined", "dana.declined.e2e@example.org");

    // The role was filled a year ago (seeded): one hired, the other declined at close-out.
    await pool.query(
      `UPDATE application a SET outcome = (CASE WHEN p.name = 'Hal Hired' THEN 'hired' ELSE 'declined' END)::application_outcome,
         outcome_reason = 'Closed out.', decided_at = '2025-11-01T00:00:00Z'
       FROM person p WHERE a.person_id = p.id AND a.role_id = $1`,
      [roleId],
    );
    await pool.query(`UPDATE role SET status = 'filled', closed_at = '2025-11-01T00:00:00Z', attachment_count = 1 WHERE id = $1`, [roleId]);

    // E08-REQ-11: the hired profile says why there is no date.
    await hm.goto(halUrl);
    await openRecords(hm);
    await expect(hm.getByTestId("records-status")).toHaveText(LABEL);
    await expect(hm.getByTestId("records-card")).not.toContainText("Kept until");

    // E08-REQ-13: the declined one in the same role keeps its date (floored at the purge start).
    await hm.goto(danaUrl);
    await openRecords(hm);
    await expect(hm.getByTestId("records-status")).toHaveText("Kept until Feb 1, 2027");

    // Settings → Records: the retention card says hired records are kept; the due list holds the declined one only.
    await hm.goto("/settings/records");
    await expect(hm.getByTestId("kept-hired")).toContainText(LABEL);
    await expect(hm.getByTestId("kept-hired")).toContainText("no purge date");
    const text = await hm.locator("main").innerText();
    expect(text).not.toContain("Hal Hired");

    // Phone width: no sideways scroll on the records page.
    await hm.setViewportSize({ width: 390, height: 844 });
    expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await pool.end();
  }
});
