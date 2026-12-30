import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { signIn } from "./sign-in-by-link";

/** Stories 26.4 to 26.8: someone's offboarding, from starting it to what the others and the person leaving see. */

const OFFICE = "kit.office@example.org";
const LEAVER = "lee.leaving@example.org";

const sized = async (page: Page, width: number) => page.setViewportSize({ width, height: 844 });
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("start it, work it, show the others their steps, and keep it from the person leaving", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const ids: string[] = [];
  const add = async (name: string, email: string, role = "interviewer") => {
    const { rows } = await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, $5) RETURNING id`, [uuidv7(), name, email, role, role === "admin" ? "manage" : "off"]);
    ids.push(rows[0].id);
    return rows[0].id as string;
  };
  try {
    await signIn(page, E2E_ADMIN_EMAIL);
    // After signing in: an empty database makes its first admin at the first link request.
    const office = await add("Kit Office", OFFICE);
    const leaver = await add("Lee Leaving", LEAVER, "admin");
    await pool.query(`INSERT INTO staff_job (job, user_id, updated_by) VALUES ('office', $1, $1) ON CONFLICT (job) DO UPDATE SET user_id = $1`, [office]);

    // Start it from their page.
    await page.goto(`/settings/users/${leaver}`);
    await page.getByRole("button", { name: "Start offboarding" }).click();
    const dialog = page.getByRole("dialog", { name: "Someone is leaving" });
    await expect(dialog).toContainText("Nothing is on record for Lee yet");
    await expectNoSeriousA11yIssues(page);
    await dialog.getByRole("button", { name: "Start offboarding" }).click();
    await expect(dialog.getByText("Enter the last day.")).toBeVisible();
    const later = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await dialog.getByLabel("Last day, the date").fill(later);
    await dialog.getByLabel("Amazon", { exact: true }).uncheck();
    await dialog.getByRole("button", { name: "Start offboarding" }).click();
    await expect(page).toHaveURL(/\/onboarding\/leaving\//);
    const url = page.url();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lee Leaving");
    await expect(page.getByText("Amazon", { exact: true })).toHaveCount(0);
    await expectNoSeriousA11yIssues(page);

    // Work it.
    const keys = page.getByTestId("offboarding-task").filter({ hasText: "Keys and fob" });
    await keys.getByRole("checkbox", { name: "Keys and fob" }).click();
    await expect(keys).toContainText("Marked done by");
    await page.getByRole("button", { name: "Add a step to As soon as you know" }).click();
    await page.getByRole("dialog").getByLabel("Title").fill("Plan a send-off");
    await page.getByRole("dialog").getByRole("button", { name: "Add step" }).click();
    await expect(page.getByText("Plan a send-off", { exact: true })).toBeVisible();

    // The module's first page, and the person's page.
    await page.goto("/onboarding");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Starting and leaving");
    await expect(page.getByTestId("leaving-row")).toContainText("Lee Leaving");
    await expectNoSeriousA11yIssues(page);
    await page.goto(`/settings/users/${leaver}`);
    await expect(page.getByTestId("portal-access")).toContainText(/Offboarding, 3 of \d+ done/);

    // Show the others their steps.
    await page.goto(url);
    await page.getByRole("button", { name: "Show them their steps" }).click();
    await expect(page.getByTestId("who-has-steps")).toContainText("These people see their own steps");

    // On a phone.
    await sized(page, 390);
    await noSideways(page);
    await expectNoSeriousA11yIssues(page);
    await page.goto("/onboarding");
    await noSideways(page);
    await sized(page, 1280);

    // The office sees their own steps and nothing else; the person leaving sees nothing.
    const other = await browser.newContext();
    const theirs = await other.newPage();
    await signIn(theirs, OFFICE);
    await theirs.goto("/my-tasks");
    const mine = theirs.getByTestId("my-task").filter({ hasText: "Charge card" });
    await expect(mine).toContainText("for Lee Leaving, last day");
    await mine.getByRole("button", { name: /Mark done/ }).click();
    await expect(theirs.getByTestId("my-tasks-done")).toContainText("Charge card");
    await expectNoSeriousA11yIssues(theirs);
    expect((await theirs.goto(url))!.status()).toBe(404);
    await other.close();

    const own = await browser.newContext();
    const lee = await own.newPage();
    await signIn(lee, LEAVER);
    expect((await lee.goto(url))!.status()).toBe(404);
    await lee.goto("/onboarding");
    await expect(lee.getByRole("main")).not.toContainText("Lee Leaving");
    await lee.goto("/");
    await expect(lee.getByRole("main")).not.toContainText("Lee Leaving");
    await lee.goto("/settings/access-log");
    await expect(lee.getByRole("main")).not.toContainText("offboarding");
    await own.close();

    // Turning access off from the offboarding ticks the step and keeps the page.
    await page.goto(url);
    await page.getByRole("button", { name: "Turn off portal access" }).click();
    await expect(page.getByTestId("access-is-off")).toBeVisible();
    await expect(page.getByTestId("offboarding-task").filter({ hasText: "Staff portal" })).toHaveAttribute("data-state", "done");
    await page.goto(`/settings/users/${leaver}`);
    await expect(page.getByTestId("offboarding-line")).toContainText("What Lee left in the portal is on that page too.");
    await expect(page.getByRole("heading", { name: "Before you’re done" })).toHaveCount(0);
  } finally {
    await pool.query(`DELETE FROM offboarding`);
    await pool.query(`DELETE FROM staff_job`);
    await pool.query(`DELETE FROM possession`);
    for (const id of ids) {
      await pool.query(`DELETE FROM session WHERE user_id = $1`, [id]);
      await pool.query(`UPDATE "user" SET active = false, email = $2 WHERE id = $1`, [id, `${id}@example.org`]);
    }
    await pool.end();
  }
});
