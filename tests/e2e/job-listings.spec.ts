import { fillContact } from "./apply-contact";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "careers.manager@example.org";
const FIXTURES = ".data/e2e-fixtures";

const WORSHIP = "Worship and Arts";
const KIDS = "Children and Youth";
const MAIN = "Main campus";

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

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}

async function noSideways(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

const LONG_DESCRIPTION = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the listing description for the worship leader.`).join("\n");

test("careers page: listing fields, photo cards, filters, empty states, job page, error summary and accessibility", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, 'hiring_manager', true) ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Cass Manager", HM_EMAIL],
  );

  // E11-REQ-05: the hiring manager sets the three listing fields on the Application step.
  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  const worshipId = await createOpenRole(hm, "Listing Worship Leader");
  await hm.goto(`/roles/${worshipId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  await card.getByLabel("Public description").fill(LONG_DESCRIPTION);
  await expect(card.getByLabel("Employment type").locator("option")).toHaveText(["Not set", "Full-time", "Part-time", "Contract", "Temporary", "Internship"]);
  await expect(card.getByText("Shown on the jobs page. Leave blank to hide.")).toBeVisible();
  await card.getByLabel("Department", { exact: true }).fill(WORSHIP);
  await card.getByLabel("Location").fill(MAIN);
  await card.getByLabel("Employment type").selectOption("full_time");
  await card.getByLabel("One-line hook").fill("Raise up the next worship leaders.");
  await card.getByLabel("Card photo").selectOption("worship");
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${worshipId}/setup?step=2`);
  const saved = hm.getByTestId("online-applications");
  await expect(saved.getByLabel("Department", { exact: true })).toHaveValue(WORSHIP);
  await expect(saved.getByLabel("Location")).toHaveValue(MAIN);
  await expect(saved.getByLabel("Employment type")).toHaveValue("full_time");
  await expect(saved.getByLabel("One-line hook")).toHaveValue("Raise up the next worship leaders.");
  await expect(saved.getByLabel("Card photo")).toHaveValue("worship");
  await hmContext.close();

  // Three more listed roles, written straight to the database to keep the run short.
  const addRole = async (title: string, department: string | null, location: string | null, type: string | null) => {
    const id = uuidv7();
    await pool.query(
      `INSERT INTO role (id, title, status, takes_applications, public_description, department, location, employment_type, created_by)
       SELECT $1, $2, 'open', true, $3, $4, $5, $6, created_by FROM role WHERE id = $7`,
      [id, title, `${title}: a short description.`, department, location, type, worshipId],
    );
    await pool.query(
      `INSERT INTO role_setup_version (id, role_id, version, definition, locked_at, created_by, created_at)
       SELECT $1, $2, 1, definition, locked_at, created_by, now() FROM role_setup_version WHERE role_id = $3 AND version = 1`,
      [uuidv7(), id, worshipId],
    );
    return id;
  };
  await addRole("Listing Choir Director", WORSHIP, MAIN, "part_time");
  await addRole("Listing Kids Coordinator", KIDS, MAIN, "full_time");
  await addRole("Listing Office Admin", null, MAIN, null);
  // Only these four are listed from here on (other specs leave their own open roles behind).
  await pool.query(`UPDATE role SET takes_applications = false WHERE title NOT LIKE 'Listing %'`);

  // E11-REQ-06: the list at 1280.
  const desktop = await browser.newContext();
  const visitor = await desktop.newPage();
  const response = await visitor.goto("/jobs");
  expect(response?.headers()["x-robots-tag"]).toBeUndefined(); // E12-REQ-10: /jobs may be indexed
  await expect(visitor.getByRole("heading", { name: "Join our team", level: 1 })).toBeVisible();
  // The church's banner: the logo goes to the church's home page, the nav to the list.
  await expect(visitor.getByRole("banner").getByRole("link", { name: "Christ Community Church" })).toHaveAttribute("href", "https://www.ccconbell.com");
  await expect(visitor.getByRole("banner").getByRole("link", { name: "Open positions" })).toHaveAttribute("href", "/jobs");
  await expect(visitor.getByTestId("job")).toHaveCount(4);
  const worshipCard = visitor.getByTestId("job").filter({ hasText: "Listing Worship Leader" });
  await expect(worshipCard.getByRole("link", { name: "View position: Listing Worship Leader" })).toHaveAttribute("href", `/jobs/${worshipId}`);
  await expect(worshipCard).toContainText(MAIN);
  await expect(worshipCard).toContainText("Full-time");
  await expect(worshipCard.getByTestId("job-hook")).toHaveText("Raise up the next worship leaders.");
  await expect(worshipCard.getByRole("img")).toHaveAttribute("src", "/careers/worship.webp");
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveCount(1);
  // The church website's footer is not copied: one line, no links.
  await expect(visitor.getByRole("contentinfo")).toHaveText("Christ Community Church · Careers");
  await expect(visitor.getByRole("contentinfo").getByRole("link")).toHaveCount(0);
  // No link to a placeholder address, and nothing sends an applicant to email a resume.
  await expect(visitor.locator('a[href="#"]')).toHaveCount(0);
  await visitor.getByText("How do I apply?").press("Enter");
  await expect(visitor.getByText("Choose a position on this page and click Apply.")).toBeVisible();
  await expect(visitor.getByTestId("job-status")).toHaveText("Showing all 4 positions");
  await expectNoSeriousA11yIssues(visitor);

  // E11-REQ-07: every location is the same, so there is no Location filter.
  await expect(visitor.getByRole("search", { name: "Filter positions" })).toBeVisible();
  await expect(visitor.getByLabel("Department")).toBeVisible();
  await expect(visitor.getByLabel("Employment type")).toBeVisible();
  await expect(visitor.getByLabel("Location")).toHaveCount(0);

  // Picking a department filters in place, keeps the choice in the address, survives a reload, and clears.
  await visitor.getByLabel("Department").selectOption(WORSHIP);
  await expect(visitor.getByTestId("job")).toHaveCount(2);
  await expect(visitor.getByTestId("job-status")).toHaveText("Showing 2 of 4 positions");
  await expect(visitor).toHaveURL(/\?department=Worship\+and\+Arts$/);
  await visitor.reload();
  await expect(visitor.getByTestId("job")).toHaveCount(2);
  await expect(visitor.getByLabel("Department")).toHaveValue(WORSHIP);
  await visitor.getByRole("button", { name: "Clear filters" }).click();
  await expect(visitor.getByTestId("job")).toHaveCount(4);
  await expect(visitor).not.toHaveURL(/department=/);
  await expect(visitor.getByRole("button", { name: "Clear filters" })).toHaveCount(0);

  // E11-REQ-08: filters that match nothing.
  await visitor.getByLabel("Department").selectOption(KIDS);
  await visitor.getByLabel("Employment type").selectOption("part_time");
  await expect(visitor.getByText("No positions match these filters.")).toBeVisible();
  await visitor.getByTestId("no-matches").getByRole("button", { name: "Clear filters" }).click();
  await expect(visitor.getByTestId("job")).toHaveCount(4);

  // E11-REQ-11: Tab from load reaches the skip link first; Enter moves focus to main.
  await visitor.goto("/jobs");
  await visitor.keyboard.press("Tab");
  const skip = visitor.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await visitor.keyboard.press("Enter");
  await expect(visitor.locator("main#main")).toBeFocused();

  // E11-REQ-09: the job page at 1280.
  await visitor.getByRole("link", { name: /Listing Worship Leader/ }).click();
  await expect(visitor).toHaveURL(new RegExp(`/jobs/${worshipId}$`));
  await expect(visitor.getByRole("link", { name: "All jobs" })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Listing Worship Leader", level: 1 })).toBeVisible();
  await expect(visitor.getByTestId("job-meta")).toContainText(MAIN);
  await expect(visitor.getByTestId("job-description")).toContainText("Line 2 of the listing description");
  const aside = visitor.getByRole("complementary", { name: "Job summary" });
  await expect(aside).toContainText(WORSHIP);
  await expect(aside).toContainText("Full-time");
  await expect(visitor.getByTestId("sticky-apply")).toBeHidden();
  await expectNoSeriousA11yIssues(visitor);
  // Story 15.1: Apply opens the application on its own page.
  await aside.getByRole("link", { name: "Apply for this job" }).click();
  await expect(visitor).toHaveURL(new RegExp(`/jobs/${worshipId}/apply$`));
  await expect(visitor.getByRole("heading", { name: "Listing Worship Leader", level: 1 })).toBeVisible();
  await expectNoSeriousA11yIssues(visitor);

  // E11-REQ-10, 11: the error summary, at 1280 first for axe, then on a phone.
  await mkdir(FIXTURES, { recursive: true });
  await writeFile(`${FIXTURES}/notes.txt`, "plain text");
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const mobile = await phone.newPage();
  await mobile.goto(`/jobs/${worshipId}`);
  await expect(mobile.getByRole("complementary", { name: "Job summary" })).toBeHidden();
  await expectNoSeriousA11yIssues(mobile);
  await noSideways(mobile);

  // The sticky bar shows only while the top link is off screen.
  const sticky = mobile.getByTestId("sticky-apply");
  await expect(sticky).toBeHidden();
  await mobile.evaluate(() => window.scrollTo(0, 500));
  await expect(sticky).toBeVisible();
  await expect(sticky.getByRole("link", { name: "Apply for this job" })).toBeVisible();
  // Scrolled to the end, the footer's line sits above the bar.
  await mobile.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const barTop = (await sticky.boundingBox())!.y;
  const lineBottom = await mobile.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("footer")!);
    return range.getBoundingClientRect().bottom;
  });
  expect(lineBottom).toBeLessThanOrEqual(barTop);
  await sticky.getByRole("link", { name: "Apply for this job" }).click();
  await expect(mobile).toHaveURL(new RegExp(`/jobs/${worshipId}/apply$`));
  await expectNoSeriousA11yIssues(mobile);
  await noSideways(mobile);
  await fillContact(mobile, "Listing Applicant", "listing.applicant@example.org");

  await mobile.getByLabel("Resume").setInputFiles(`${FIXTURES}/notes.txt`);
  await mobile.getByLabel("Cover letter").setInputFiles(`${FIXTURES}/notes.txt`);
  await mobile.getByRole("button", { name: "Submit application" }).click();
  const summary = mobile.getByTestId("error-summary");
  await expect(summary).toBeFocused();
  await expect(summary.getByRole("heading")).toHaveText("There are 2 problems with your application");
  await expect(summary.getByRole("link")).toHaveCount(2);
  await expectNoSeriousA11yIssues(mobile);
  await summary.getByRole("link").nth(1).click();
  await expect(mobile.getByLabel("Cover letter")).toBeFocused();
  await summary.getByRole("link").nth(0).click();
  await expect(mobile.getByLabel("Resume")).toBeFocused();

  // Phone list: the filters sit in a closed disclosure; opening it shows them.
  await mobile.goto("/jobs");
  const filters = mobile.getByTestId("filters");
  await expect(filters).not.toHaveAttribute("open", "");
  await expect(mobile.getByLabel("Department")).toBeHidden();
  await mobile.getByText("Filter positions", { exact: true }).first().click();
  await expect(mobile.getByLabel("Department")).toBeVisible();
  await mobile.getByLabel("Department").selectOption(WORSHIP);
  await expect(mobile.getByText("1 active")).toBeVisible();
  await expect(mobile.getByTestId("job")).toHaveCount(2);
  await expectNoSeriousA11yIssues(mobile);
  await noSideways(mobile);
  await mobile.setViewportSize({ width: 320, height: 700 });
  await noSideways(mobile);

  // The offline-role page keeps the empty-card look; and a role with a missing field shows no blank row.
  const offline = uuidv7();
  const notListed = await mobile.goto(`/jobs/${offline}`);
  expect(notListed?.status()).toBe(404); // E12-REQ-13
  await expect(mobile.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await expect(mobile.getByTestId("not-taking-applications")).toContainText("isn't taking applications");
  await expect(mobile.getByRole("link", { name: "See open positions" })).toHaveAttribute("href", "/jobs");

  // E11-REQ-08: nothing open.
  await pool.query(`UPDATE role SET takes_applications = false`);
  await mobile.goto("/jobs");
  await expect(mobile.getByTestId("no-jobs")).toContainText("No open positions right now.");
  await expect(mobile.getByTestId("no-jobs")).toContainText("Please check back soon. New roles are posted here first.");
  await noSideways(mobile);
  await expect(mobile.getByTestId("filters")).toHaveCount(0);
  await expectNoSeriousA11yIssues(mobile);
  await visitor.goto("/jobs");
  await expectNoSeriousA11yIssues(visitor);
  await phone.close();
  await desktop.close();
  await pool.end();
});
