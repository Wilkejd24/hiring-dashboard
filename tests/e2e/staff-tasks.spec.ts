import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { recordHireDialog, startDateIn } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";

/** Story 20.3: a manager gives a Staff person a task; they see it on Home, finish it, and learn nothing else. Made-up people. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "taylor.tasks.hm@example.org";
const STAFF_EMAIL = "morgan.tasks@example.org";
const HIRE_EMAIL = "robin.tasks.e2e@example.org";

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
}

test("a Staff person is given a task, sees it on Home and finishes it, on a computer and a phone", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  for (const [email, name, role] of [[HM_EMAIL, "Taylor Moss", "hiring_manager"], [STAFF_EMAIL, "Morgan Reed", "staff"]]) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role]);
  }
  await pool.end();

  const desktop = { viewport: { width: 1280, height: 900 } };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const hm = await (await browser.newContext(desktop)).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("Facilities Coordinator");
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Robin Vale");
  await add.getByLabel("Email address").fill(HIRE_EMAIL);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name: "Robin Vale", level: 1 })).toBeVisible();
  await recordHireDialog(hm, { closeRole: false, startDate: startDateIn(12) });
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();
  const section = await openOnboarding(hm);
  const personUrl = hm.url();
  await section.getByRole("button", { name: "Start onboarding…" }).click();
  await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click();
  await expect(section.getByTestId("onboarding-task").first()).toBeVisible();

  const dialog = hm.locator("[data-testid=onboarding-task-dialog][open]");
  async function give(title: string, days: number, details: string) {
    await section.getByTestId("onboarding-add").click();
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Details").fill(details);
    await dialog.getByLabel("Who does it").selectOption({ label: "A staff member" });
    await dialog.getByLabel("Staff member", { exact: true }).selectOption({ label: "Morgan Reed · sees only their tasks" });
    await expect(dialog.getByTestId("staff-owner-note")).toHaveText("Morgan Reed will see Robin Vale’s name, role and start date.");
    await dialog.getByLabel("Due date").fill(startDateIn(days));
  }
  async function save() {
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
  }
  await give("Meet Robin at the east entrance", 30, "Be there by 8:45.");
  await save();
  await give("Order a name badge", -3, "Name as they like to be called.");
  await save();
  await give("Prepare desk and keys", 3, "Desk in the music office. Keys are in the front office safe.");
  await save();

  for (const options of [desktop, phone]) {
    const page = await (await browser.newContext(options)).newPage();
    await signIn(page, STAFF_EMAIL);
    const home = page.getByTestId("home");
    await expect(home.getByTestId("my-task")).toHaveCount(2);
    await expect(home.getByTestId("my-task").first()).toContainText("Order a name badge");
    await expect(home.getByTestId("my-task").first()).toContainText("Late");
    await expect(home).toContainText("for Robin Vale, starts ");
    await expect(home).not.toContainText(HIRE_EMAIL);
    await home.getByRole("link", { name: "See all your tasks" }).click();
    await expect(page).toHaveURL(/\/my-tasks$/);
    await expect(page.getByTestId("my-task")).toHaveCount(3);
    await expect(page.getByTestId("my-tasks")).toContainText("Be there by 8:45.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.context().close();
  }

  const page = await (await browser.newContext(phone)).newPage();
  await signIn(page, STAFF_EMAIL);
  await page.getByTestId("my-task").filter({ hasText: "Order a name badge" }).getByRole("button", { name: /Mark done/ }).click();
  await expect(page.getByText("Task done")).toBeVisible();
  await expect(page.getByTestId("my-task")).toHaveCount(1);
  await page.goto("/my-tasks");
  await expect(page.getByTestId("my-tasks-done")).toContainText("Order a name badge");
  await page.goto(personUrl);
  await expect(page.getByText("You do not have permission to see this page.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Robin");
});
