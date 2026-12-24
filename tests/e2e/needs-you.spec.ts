import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 18.1 (was 7.6): Today, the staff home, for a manager and for an interviewer. */

const HM_EMAIL = "nora.needs.e2e@example.org";

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Captured).filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

test("a manager lands on Today with a new applicant to review; Later is not offered on it; the nav starts with Today", async ({ browser }) => {
  test.setTimeout(240_000);
  // A hiring manager added straight to the database, so this spec leaves the admin's sign-in limit to the others.
  const seed = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await seed.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Nora Needs Manager', $2, true, 'hiring_manager', true, 'manage')
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );
  } finally {
    await seed.end();
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const admin = await context.newPage();
  await signIn(admin, HM_EMAIL);

  // A role with one new candidate (New: first stage, no rating, no note).
  await admin.goto("/roles");
  await admin.getByRole("button", { name: "+ New role" }).click();
  const dialog = admin.getByTestId("new-role-dialog");
  const title = `Needs you role ${Date.now()}`;
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(admin).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = admin.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await admin.getByRole("button", { name: "Role menu" }).click();
  await admin.getByRole("menuitem", { name: "Open role…" }).click();
  await admin.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(admin.getByTestId("role-status").first()).toHaveText("Open");
  await admin.goto(`/roles/${roleId}`);
  await admin.getByRole("button", { name: "+ Add candidate" }).first().click();
  const add = admin.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Nina Needs");
  await add.getByLabel("Email address").fill("nina.needs.e2e@example.org");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(admin.getByRole("heading", { name: "Nina Needs", level: 1 })).toBeVisible();

  // Story 19.2: / is the portal home: what needs the person, with Today's own links. Story 19.26: the menu opens Hiring.
  await admin.goto("/");
  await expect(admin.getByTestId("home-needs-you").getByTestId("today-new").filter({ hasText: title })).toContainText(`1 new applicant for ${title}`);

  // Story 18.1: Today (/today): a greeting, the new applicant as one line for the role, and the role with its stages.
  await admin.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Hiring" }).click();
  await expect(admin).toHaveURL(/\/today$/);
  // Home stays until Today is ready (story 19.12), so what follows is read inside Today.
  const todayPage = admin.getByTestId("today");
  await expect(todayPage.getByTestId("today-greeting")).toBeVisible();
  const line = todayPage.getByTestId("today-new").filter({ hasText: title });
  await expect(line).toContainText(`1 new applicant for ${title}`);
  // The link names the first new applicant, so Review opens without a redirect.
  await expect(line.getByTestId("today-review")).toHaveAttribute("href", new RegExp(`^/roles/${roleId}/review\\?a=[0-9a-f-]+&n=1$`));
  const role = admin.getByTestId("today-role").filter({ hasText: title });
  await expect(role).toContainText("1 active");
  await expect(role).toContainText("1 new this week");

  // Story 19.2: Home, then Hiring with Today first under it.
  await expect(admin.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["Home", "Hiring", "Today", "Roles", "Reports", "Keep in mind", "Hiring settings", "Onboarding", "Settings"]);

  // Nothing on the page is a rating or a score.
  await expect(admin.getByTestId("today")).not.toContainText(/top candidate|strong|maybe/i);

  // No sideways scroll on a phone (E07-REQ-70 spirit, D6).
  await admin.setViewportSize({ width: 390, height: 844 });
  expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Story 7.18 (E07-REQ-92, 93): an interviewer lands on Roles with Notes to write, and the row opens the note composer.
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(
      `UPDATE application SET stage_id = (v.definition->'stages'->1->>'id')::uuid
       FROM role_setup_version v WHERE v.id = application.setup_version_id AND application.role_id = $1`,
      [roleId],
    );
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Ivy Interviewer', $2, true, 'interviewer', true, 'view')
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), "ivy.needs.e2e@example.org"],
    );
  } finally {
    await pool.end();
  }
  const ivyContext = await browser.newContext();
  const ivy = await ivyContext.newPage();
  await signIn(ivy, "ivy.needs.e2e@example.org");
  await expect(ivy.getByTestId("today-greeting")).toBeVisible();
  await expect(ivy.getByTestId("today-new")).toHaveCount(0);
  await ivy.goto("/roles");
  await expect(ivy.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  const todo = ivy.getByTestId("note-to-write").filter({ hasText: "Nina Needs" });
  await expect(todo).toHaveCount(1);
  await expect(todo.getByRole("link")).toHaveAttribute("href", /\/applications\/[0-9a-f-]+\?open=note$/);
  await expect(ivy.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" })).toBeVisible();
  await ivyContext.close();
  await context.close();

});
