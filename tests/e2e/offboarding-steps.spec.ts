import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { signIn } from "./sign-in-by-link";

/** Stories 26.2 and 26.3: the offboarding list, who does what, and what a staff member has. */

const EMAIL = "harper.hasthings@example.org";
const TITLE = "Hand back the van key";

test("the offboarding list, the jobs and what someone has", async ({ page }) => {
  test.setTimeout(120_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  let id = "";
  try {
    await signIn(page, E2E_ADMIN_EMAIL);
    // After signing in: an empty database makes its first admin at the first link request.
    id = (await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Harper Hasthings', $2, true, 'interviewer', true) RETURNING id`, [uuidv7(), EMAIL])).rows[0].id as string;

    // Settings, Steps: both lists and who does what.
    await page.goto("/settings/onboarding");
    await expect(page.getByTestId("offboarding-list")).toContainText("22 steps, from the day you know to three months later");
    await page.getByRole("button", { name: "Change Office" }).click();
    const job = page.getByRole("dialog", { name: "Who does Office?" });
    await job.getByLabel("Staff member").selectOption({ label: "Harper Hasthings" });
    await job.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("who-does-what")).toContainText("Harper Hasthings");
    await expectNoSeriousA11yIssues(page);

    // The list: add, edit, move, remove. The portal's own steps stay.
    await page.getByRole("link", { name: "Change the steps of offboarding" }).click();
    await expect(page.getByRole("heading", { name: "Offboarding", level: 2 })).toBeVisible();
    await expect(page.getByText("Part of the portal, always here").first()).toBeVisible();
    await page.getByRole("button", { name: "Add a step to Last day: collect" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Title").fill(TITLE);
    await dialog.getByRole("button", { name: "Add step" }).click();
    await expect(page.getByText(TITLE, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: `Move ${TITLE} up` }).click();
    await page.getByRole("button", { name: `Edit step ${TITLE}` }).click();
    await dialog.getByLabel("Title").fill(`${TITLE} and fob`);
    await dialog.getByRole("button", { name: "Save step" }).click();
    await expect(page.getByText(`${TITLE} and fob`, { exact: true })).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: `Remove step ${TITLE} and fob` }).click();
    await expect(page.getByText(`${TITLE} and fob`)).toHaveCount(0);

    // A person's page: what they have.
    await page.goto(`/settings/users/${id}`);
    const card = page.locator("details", { hasText: "What Harper has" });
    await expect(card.locator("summary")).toContainText("Nothing on record yet");
    await card.locator("summary").click();
    await card.getByRole("button", { name: "Change Keys and fob" }).click();
    await dialog.getByRole("button", { name: "They have it" }).click();
    await dialog.getByLabel("Note (optional)").fill("2 keys and a fob");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(card.getByTestId("possession").filter({ hasText: "Keys and fob" })).toContainText("2 keys and a fob");
    await card.getByRole("button", { name: "Add something else" }).click();
    await dialog.getByLabel("What it is").fill("Van key");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(card.locator("summary")).toContainText("Keys and fob, Van key");
    await expectNoSeriousA11yIssues(page);
  } finally {
    if (id) {
      await pool.query(`DELETE FROM possession WHERE person_id = $1`, [id]);
      await pool.query(`DELETE FROM staff_job`);
      await pool.query(`DELETE FROM "user" WHERE id = $1`, [id]);
    }
    await pool.end();
  }
});
