import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Epic 16 story 5: set a role's scorecard, fill one in after an interview, see it on the profile. Every person is made up. */

const HM_EMAIL = "sid.scorecards@example.org";
const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";

async function emailsTo(address: string) {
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
}

test("a scorecard is asked for after the interview and summed up on the profile, at phone width", async ({ browser }) => {
  test.setTimeout(120_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  if ((await pool.query(`SELECT 1 FROM "user"`)).rowCount === 0) {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  }
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Sid Scorecards', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`, [uuidv7(), HM_EMAIL]);
  await pool.query(`DELETE FROM calendar_connection`);

  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(page, HM_EMAIL);
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill("Scorecard Role");
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByTestId("scorecard-items").locator("summary").click();
  await page.getByLabel("Things to rate").fill("Musicianship\nTeamwork");
  await page.getByRole("button", { name: "Save scorecard" }).click();
  await expect(page.getByTestId("scorecard-items")).toContainText("(2)");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  await page.getByTestId("add-candidate-dialog").getByLabel("Name").fill("Cora Scorecard");
  await page.getByTestId("add-candidate-dialog").getByLabel("Email address").fill("cora.scorecard.e2e@example.org");
  await page.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: "Cora Scorecard", level: 1 })).toBeVisible();
  const profileUrl = page.url();

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Schedule interview" }).click();
  const dialog = page.getByTestId("schedule-interview-dialog");
  await dialog.getByTestId("interview-type-picker").getByRole("radio", { name: "In person" }).click();
  await dialog.getByLabel("Date").fill(new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByLabel("Start time").fill("10:15");
  await dialog.getByRole("button", { name: "Send email invites" }).click();
  await expect(dialog).toBeHidden();
  // The interview has now happened.
  await pool.query(`UPDATE interview SET starts_at = now() - interval '1 day' WHERE application_id = $1`, [profileUrl.match(/applications\/([0-9a-f-]+)/)![1]]);
  await pool.end();

  await page.goto("/today");
  const ask = page.getByTestId("today-row").filter({ hasText: "Cora Scorecard" });
  await expect(ask).toContainText("Fill in your scorecard for Cora Scorecard");
  await ask.getByRole("link", { name: "Fill it in" }).click();
  await page.getByRole("button", { name: "Fill in scorecard" }).click();
  const card = page.getByTestId("scorecard-dialog");
  await card.getByLabel("Musicianship").selectOption({ label: "Good" });
  await card.getByRole("radio", { name: "Yes", exact: true }).check();
  await page.waitForTimeout(500);
  await expectNoSeriousA11yIssues(page, { include: ["[data-testid=scorecard-dialog]"] });
  await card.getByRole("button", { name: "Submit scorecard" }).click();
  await expect(page.getByTestId("scorecards")).toContainText("1 of 1 in · 1 Yes");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
