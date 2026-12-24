import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Epic 16 story 6: save an interview setup in Settings and start an interview from it. Every person is made up. */

const HM_EMAIL = "tess.templates@example.org";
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

test("a saved setup fills the schedule form, at phone width", async ({ browser }) => {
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
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Tess Templates', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`, [uuidv7(), HM_EMAIL]);
  await pool.query(`DELETE FROM interview_template`);
  await pool.query(`DELETE FROM calendar_connection`);
  await pool.end();

  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(page, HM_EMAIL);
  await page.goto("/settings/interviews");
  await expect(page.getByRole("heading", { name: "Interview templates", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "New template" }).click();
  const form = page.getByTestId("template-dialog");
  await form.getByLabel("Name").fill("Coffee chat");
  await form.getByRole("radio", { name: "In person" }).check();
  await form.getByRole("radio", { name: "30 minutes" }).check();
  await form.getByLabel("Address").fill("1 Example Street");
  await form.getByLabel("Notes for interviewers (optional)").fill("Keep it informal.");
  await page.waitForTimeout(500);
  await expectNoSeriousA11yIssues(page, { include: ["[data-testid=template-dialog]"] });
  await form.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByTestId("interview-template")).toContainText("Coffee chat");
  await expect(page.getByTestId("interview-template")).toContainText("In person · 30 minutes");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill("Templates Role");
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  await page.getByTestId("add-candidate-dialog").getByLabel("Name").fill("Toby Template");
  await page.getByTestId("add-candidate-dialog").getByLabel("Email address").fill("toby.template.e2e@example.org");
  await page.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: "Toby Template", level: 1 })).toBeVisible();

  // On a phone the action is in More.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Schedule interview" }).click();
  const dialog = page.getByTestId("schedule-interview-dialog");
  await dialog.getByLabel("Start from a template").selectOption({ label: "Coffee chat" });
  await expect(dialog.getByTestId("interview-type-picker").getByRole("radio", { name: "In person" })).toBeChecked();
  await expect(dialog.getByTestId("interview-length-picker").getByRole("radio", { name: "30 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Address", { exact: true })).toHaveValue("1 Example Street");
  await expect(dialog.getByLabel("Notes for interviewers (optional)")).toHaveValue("Keep it informal.");
});
