import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab } from "./profile-tabs";

/**
 * Story 20 (E07-REQ-116..118): Previous and Next on the profile step through the role page's list the user came
 * from (its Showing choice and sort), keep the tab, and use the default order when the address carries no list.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "pia.pager@example.org";
const HM_NAME = "Pia Pager";
const ROLE = "Pager Choir Director";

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
  await page.goto("/roles");
}

async function addCandidate(page: Page, roleUrl: string, name: string) {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

test("Previous and Next follow the list the profile was opened from, keep the tab, and stop at the ends", async ({ browser }) => {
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
      [uuidv7(), HM_NAME, HM_EMAIL],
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

    // Ann stays Applied; Bea and Cy move to Interview (a move forward needs no reason).
    for (const name of ["Ann Pager", "Bea Pager", "Cy Pager"]) await addCandidate(hm, roleUrl, name);
    for (const name of ["Bea Pager", "Cy Pager"]) {
      await hm.goto(roleUrl);
      await hm.getByRole("link", { name }).click();
      await hm.getByRole("button", { name: "Move ▾" }).click();
      await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
      await hm.locator("[data-testid=move-dialog][open]").getByRole("button", { name: "Move", exact: true }).click();
      await expect(hm.getByTestId("profile-stage")).toHaveText("Interview");
    }
    const { rows } = await pool.query<{ definition: { stages: { id: string; name: string }[] } }>(
      `SELECT definition FROM role_setup_version WHERE role_id = $1 ORDER BY version DESC LIMIT 1`,
      [roleId],
    );
    const interviewId = rows[0].definition.stages.find((s) => s.name === "Interview")!.id;

    // E07-REQ-116, 117: the list sorted by name; opening the second carries it, so the header says 2 of 3.
    await hm.goto(`${roleUrl}?sort=name`);
    await hm.getByRole("link", { name: "Bea Pager" }).click();
    await expect(hm.getByRole("heading", { name: "Bea Pager", level: 1 })).toBeVisible();
    await expect(hm.getByTestId("pager-position")).toHaveText("2 of 3");
    await hm.getByTestId("pager-next").click();
    await expect(hm.getByRole("heading", { name: "Cy Pager", level: 1 })).toBeVisible();
    await expect(hm.getByTestId("pager-position")).toHaveText("3 of 3");
    // E07-REQ-118: the last candidate has Next off; Previous goes back.
    await expect(hm.getByTestId("pager-next")).toHaveAttribute("aria-disabled", "true");
    await hm.getByTestId("pager-previous").click();
    await expect(hm.getByRole("heading", { name: "Bea Pager", level: 1 })).toBeVisible();
    await hm.getByTestId("pager-previous").click();
    await expect(hm.getByRole("heading", { name: "Ann Pager", level: 1 })).toBeVisible();
    await expect(hm.getByTestId("pager-position")).toHaveText("1 of 3");
    await expect(hm.getByTestId("pager-previous")).toHaveAttribute("aria-disabled", "true");

    // E07-REQ-116: the Showing choice is carried too: only the two in Interview, and Next keeps the Activity tab.
    await hm.goto(`${roleUrl}?chip=stage:${interviewId}&sort=name`);
    await hm.getByRole("link", { name: "Bea Pager" }).click();
    await expect(hm.getByTestId("pager-position")).toHaveText("1 of 2");
    await openTab(hm, "Activity");
    await hm.getByTestId("pager-next").click();
    await expect(hm.getByRole("heading", { name: "Cy Pager", level: 1 })).toBeVisible();
    await expect(hm.getByTestId("pager-position")).toHaveText("2 of 2");
    await expect(hm.getByRole("tab", { name: /^Activity/ })).toHaveAttribute("aria-selected", "true");

    // Links inside the profile keep the list order: the notice's Application tab link carries Showing and sort.
    await hm.goto(`${hm.url().split("?")[0]}?chip=stage:${interviewId}&sort=name&notice=upload_failed`);
    await hm.getByTestId("upload-failed-notice").getByRole("link", { name: "Application tab" }).click();
    await expect(hm.getByRole("tab", { name: /^Application/ })).toHaveAttribute("aria-selected", "true");
    expect(hm.url()).toContain(`chip=stage%3A${interviewId}`);
    expect(hm.url()).toContain("sort=name");
    await expect(hm.getByTestId("pager-position")).toHaveText("2 of 2");

    // E07-REQ-117: a bare address uses the role page's default order (stage order): Ann, Bea, Cy.
    await hm.goto(hm.url().split("?")[0]);
    await expect(hm.getByTestId("pager-position")).toHaveText("3 of 3");
  } finally {
    await pool.end();
  }
});
