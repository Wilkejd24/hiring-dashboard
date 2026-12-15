import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 21 (E07-REQ-119..128, decision D8): role setup in five steps. Details, Application, Stages, Candidate steps,
 * Review and open; one at a time, kept in `step=`; Save and continue; Save and finish later while Draft;
 * Open the role names a missing step.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const ROLE = "Setup Steps Pastor";
const NAMES = ["Details", "Application", "Stages", "Candidate steps", "Review and open"];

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

test("role setup in five steps: create, walk the steps, finish later, open blocked, open, sections, phone", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);

  // E07-REQ-128: a new role lands on Setup, step 1 (Details).
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = page.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  const setup = (step: number) => `/roles/${roleId}/setup?step=${step}`;
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Details", exact: true })).toBeVisible();

  // E07-REQ-119, 120: five steps down the left side on a laptop; the phone's "Step n of 5" is not shown.
  const list = page.getByTestId("step-list");
  await expect(list.getByRole("link")).toHaveCount(5);
  for (const name of NAMES) await expect(list.getByRole("link", { name: new RegExp(`^\\d?✓?\\s*${name}`) })).toBeVisible();
  await expect(page.getByTestId("step-of")).toBeHidden();
  // Done marks come from the saved role: Details, Application (online off), Stages and Candidate steps are done; Review is not.
  await expect(list.getByRole("link", { name: /Details \(done\)/ })).toBeVisible();
  await expect(list.getByRole("link", { name: /Review and open \(not done\)/ })).toBeVisible();

  // E07-REQ-122: Save and continue on Details with an empty title shows the error and stays on Details.
  await page.getByLabel("Title", { exact: true }).fill("");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByTestId("setup-step").getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Details", exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/step=2/);
  // A valid title saves and opens step 2; there is no Back on the first step.
  await expect(page.getByRole("link", { name: "Back", exact: true })).toHaveCount(0);
  await page.getByLabel("Title", { exact: true }).fill(`${ROLE} Edited`);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/step=2$/);
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Application", exact: true })).toBeVisible();

  // E07-REQ-124: the Application step holds the online toggle, the description, the form questions and a preview link.
  await expect(page.getByLabel("Take applications online")).toBeVisible();
  await expect(page.getByLabel("Public description")).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Add form question" })).toBeVisible();
  await expect(page.getByTestId("preview-job-page")).toHaveAttribute("href", `/jobs/${roleId}`);

  // A refused save keeps you on the step; E07-REQ-123 Save and finish later returns to Roles with the role still Draft.
  await page.getByLabel("Take applications online").check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("Write the public description before taking applications online.")).toBeVisible();
  await expect(page).toHaveURL(/step=2$/);
  await page.getByLabel("Take applications online").uncheck();
  await page.getByRole("button", { name: "Save and finish later" }).click();
  await expect(page).toHaveURL(/\/roles$/);
  await expect(page.getByRole("row", { name: new RegExp(`${ROLE} Edited`) })).toContainText("Open the role to add candidates");

  // E07-REQ-119: the step is kept in the address; reload on step 3 shows Stages.
  await page.goto(setup(3));
  await page.reload();
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Stages", exact: true })).toBeVisible();
  await expect(page.getByTestId("stage-row")).toHaveCount(6);
  // Back goes to the step before; Save and continue to the next.
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/step=2$/);
  await page.goto(setup(3));
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/step=4$/);
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Candidate steps", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/step=5$/);

  // E07-REQ-125: Review lists each step with a summary and an Edit link; Draft offers Open the role.
  const review = page.getByTestId("review-summary");
  await expect(review.getByRole("listitem")).toHaveCount(4);
  await expect(review).toContainText(`${ROLE} Edited`);
  await expect(review.getByRole("listitem").nth(3)).toContainText("None");
  await review.getByRole("link", { name: "Edit Stages" }).click();
  await expect(page).toHaveURL(/step=3$/);

  // E07-REQ-126: online applications on with no description blocks Open (the state is made in the database, as the app refuses it).
  await pool.query(`UPDATE role SET takes_applications = true, public_description = NULL WHERE id = $1`, [roleId]);
  await page.goto(setup(5));
  await page.getByRole("button", { name: "Open the role" }).click();
  const blocked = page.getByTestId("open-blocked");
  await expect(blocked).toContainText("Application isn't finished");
  await blocked.getByRole("link", { name: "Go to Application" }).click();
  await expect(page).toHaveURL(/step=2$/);
  await expect(page.getByTestId("role-status").first()).toHaveText("Draft");
  await pool.query(`UPDATE role SET takes_applications = false WHERE id = $1`, [roleId]);

  // Open the role through the existing status change.
  await page.goto(setup(5));
  await page.getByRole("button", { name: "Open the role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  await expect(page.getByRole("button", { name: "Open the role" })).toHaveCount(0);

  // E07-REQ-127: past Draft, any step opens directly; no Save and finish later; version rules stay.
  await page.goto(setup(3));
  await expect(page.getByTestId("setup-step").getByRole("heading", { name: "Stages", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save and finish later" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save and continue" })).toBeVisible();
  await page.getByRole("button", { name: "+ Add stage" }).click();
  await expect(page.getByTestId("version-banner")).toContainText("Saving creates setup version 2");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/step=4$/);
  await page.goto(setup(3));
  await expect(page.getByTestId("setup-version")).toContainText("Setup version 2");
  await expect(page.getByTestId("stage-row")).toHaveCount(7);

  // E07-REQ-121: below 1100px, "Step n of 5 · name" with a menu that lists all five steps.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const mobile = await phone.newPage();
  await signIn(mobile, E2E_ADMIN_EMAIL);
  await mobile.goto(setup(2));
  await expect(mobile.getByTestId("step-of")).toHaveText("Step 2 of 5 · Application");
  await expect(mobile.getByTestId("step-list")).toBeHidden();
  await mobile.getByTestId("step-of").click();
  await expect(mobile.getByTestId("step-menu").getByRole("link")).toHaveCount(5);
  await mobile.getByTestId("step-menu").getByRole("link", { name: /Stages/ }).click();
  await expect(mobile).toHaveURL(/step=3$/);
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await phone.close();
  await context.close();
  await pool.end();
});
