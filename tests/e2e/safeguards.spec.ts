import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { showAllSections } from "./profile-tabs";
import { recordHireDialog } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";

/**
 * The background check after 2026-12-22 (hiring manager's decision, replacing
 * E06-REQ-24..26): a works-with-minors role records a hire with no check, and
 * starting onboarding adds a "Background check" task.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "sasha.safeguards@example.org";
const HM_NAME = "Sasha Safeguards";
const ROLE = "Nursery Coordinator (safeguards e2e)";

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

async function addUser(email: string, name: string, appRole: string) {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), name, email, appRole],
    );
  } finally {
    await pool.end();
  }
}

test("works-with-minors role: the hire needs no background check; onboarding adds the task", async ({ browser }) => {
  // Sign-in link opens are rate-limited across the run: allow for the waits.
  test.setTimeout(240_000);
  await addUser(HM_EMAIL, HM_NAME, "hiring_manager");

  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);

  // A works-with-minors role, opened, with one candidate.
  await hm.getByRole("button", { name: "+ New role" }).click();
  const newRole = hm.getByTestId("new-role-dialog");
  await newRole.getByLabel("Title").fill(ROLE);
  await newRole.getByLabel("Works with minors").check();
  await newRole.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.getByRole("link", { name: "Candidates" }).click();
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Sam Rivera");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name: "Sam Rivera", level: 1 })).toBeVisible();
  await showAllSections(hm);

  await expect(hm.getByTestId("safeguard-checklist")).toHaveCount(0);

  // An Approved consistory vote can record the hire at once.
  const committee = hm.getByTestId("committee-card");
  const voteDialog = hm.getByTestId("vote-dialog");
  await committee.getByTestId("vote-committee").getByRole("button", { name: "Record…" }).click();
  await voteDialog.getByLabel("Recommended").check();
  await voteDialog.getByLabel("Also move to Consistory vote").uncheck();
  await voteDialog.getByRole("button", { name: "Save vote" }).click();
  await expect(committee.getByTestId("vote-committee-current")).toContainText("Recommended");
  await committee.getByTestId("vote-consistory").getByRole("button", { name: "Record…" }).click();
  await voteDialog.getByLabel("Approved").check();
  await expect(voteDialog.getByLabel("Also record the hire")).toBeEnabled();
  await voteDialog.getByLabel("Also record the hire").uncheck();
  await voteDialog.getByRole("button", { name: "Save vote" }).click();

  const done = await recordHireDialog(hm, { reason: "Approved by the consistory." });
  await expect(done).toBeHidden();
  await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");

  const section = await openOnboarding(hm);
  await section.getByRole("button", { name: "Start onboarding…" }).click();
  await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click();
  await expect(section.getByTestId("onboarding-task").filter({ hasText: "Background check" })).toHaveCount(1);
  await hmContext.close();
});
