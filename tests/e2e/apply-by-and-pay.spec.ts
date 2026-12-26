import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { churchDate } from "../../data/core/church-date";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "applyby.manager@example.org";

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
  await page.getByRole("button", { name: "Email me a code" }).click();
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

/** In the church's own days, as the portal counts them: in the evening UTC is a day ahead. */
const dayFromNow = (n: number) => churchDate(new Date(Date.now() + n * 24 * 3_600_000));

test("apply-by date and pay: set on the Application step, shown on the job page and list, gone after the date", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a code" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Avery Manager", HM_EMAIL],
  );

  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createOpenRole(hm, "Apply By Worship Leader");

  // E13-REQ-20: the fields, their messages, and a save.
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  await card.getByLabel("Public description").fill("Lead our Sunday worship team.");
  await expect(card.getByLabel("Unit").locator("option")).toHaveText(["Not set", "per hour", "per week", "per month", "per year"]);
  await card.getByLabel("From").fill("0");
  await card.getByLabel("Unit").selectOption("hour");
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm.getByText("Enter an amount above $0.")).toBeVisible();
  await card.getByLabel("From").fill("18");
  await card.getByLabel("To (optional)").fill("12");
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm.getByText("The top of the range can't be below the bottom.")).toBeVisible();
  await card.getByLabel("To (optional)").fill("22");
  await card.getByLabel("Apply by (optional)").fill(dayFromNow(-3));
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm.getByText("Choose today or a later date.")).toBeVisible();
  const applyBy = dayFromNow(10);
  await card.getByLabel("Apply by (optional)").fill(applyBy);
  await expectNoSeriousA11yIssues(hm);
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByTestId("online-applications").getByLabel("From")).toHaveValue("18");
  await expect(hm.getByTestId("online-applications").getByLabel("Apply by (optional)")).toHaveValue(applyBy);

  // E13-REQ-21, 23: the job page at 1280 and at 390, the list row, and the JSON-LD.
  const visitor = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await visitor.newPage();
  await page.goto(`/jobs/${roleId}`);
  const [y, m, d] = applyBy.split("-").map(Number);
  const nice = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m! - 1]} ${d}, ${y}`;
  await expect(page.getByTestId("job-meta-pay")).toHaveText("$18–$22 an hour");
  await expect(page.getByTestId("job-meta-apply-by")).toHaveText(`Apply by ${nice}`);
  await expect(page.getByTestId("job-summary-pay")).toHaveText("$18–$22 an hour");
  await expect(page.getByTestId("job-summary-apply-by")).toHaveText(nice);
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
  expect(ld.validThrough).toMatch(new RegExp(`^${applyBy}T23:59:59-0[56]:00$`));
  expect(ld.baseSalary.value).toMatchObject({ minValue: 18, maxValue: 22, unitText: "HOUR" });
  await expectNoSeriousA11yIssues(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("job-meta-pay")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yIssues(page);
  await page.goto("/jobs");
  await expect(page.getByTestId("job").filter({ hasText: "Apply By Worship Leader" })).toContainText(`Apply by ${nice}`);

  // E13-REQ-22: after the date the job is gone from the public pages, and the role stays Open with a chip.
  await pool.query(`UPDATE role SET apply_by = $1::date WHERE id = $2`, [dayFromNow(-1), roleId]);
  expect((await page.goto(`/jobs/${roleId}`))?.status()).toBe(404);
  await page.goto("/jobs");
  await expect(page.getByRole("link", { name: /Apply By Worship Leader/ })).toHaveCount(0);
  expect(await (await page.request.get("/sitemap.xml")).text()).not.toContain(roleId);
  await hm.goto(`/roles/${roleId}`);
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await expect(hm.getByTestId("apply-by-passed")).toContainText("Apply-by date passed · not listed");
  await expect(hm.getByRole("link", { name: "View posting" })).toHaveCount(0);
  await hm.getByRole("link", { name: "Change date" }).click();
  await expect(hm).toHaveURL(new RegExp(`/roles/${roleId}/setup\\?step=2`));
  await expect(hm.getByTestId("listing-status")).toContainText("Not listed: the apply-by date has passed.");

  await hmContext.close();
  await visitor.close();
  await pool.end();
});
