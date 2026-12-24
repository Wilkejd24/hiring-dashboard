import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.1: an admin sets up receipts (chart, rate, who it is open to) and switches finance access on for a Staff
 * person. Every person, account and amount is made up. Set SHOTS to a folder to keep the pictures.
 */

const STAFF_EMAIL = "jordan.ledger.e2e@example.org";
const SHOTS = process.env.SHOTS;

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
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
  await expect(page.getByRole("status")).toContainText("a sign-in link is on its way");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

// The saved message fades in and out; check and photograph the page without it.
const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/); // the title can land a moment after a client-side navigation
  await settled(page);
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-base-${name}.jpg`, type: "jpeg", quality: 80, fullPage: true, animations: "disabled" });
};

const LIST = `Expenses,,
5000,,People
5050.1,,Office paid time
5400,,Office
5420,,General office supplies
5600,,Hospitality
5603,,Hospitality events
`;

async function clear(pool: Pool) {
  for (const table of ["receipt_account", "receipt_chart_year", "receipt_mileage_rate", "receipt_settings"]) await pool.query(`DELETE FROM ${table}`);
}

test("an admin sets up receipts and gives finance access", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const admin = await adminContext.newPage();
  // The app makes its first admin only while there are no users, and another spec may have added some.
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Admin', $2, true, 'admin', true) ON CONFLICT (email) DO NOTHING`, [uuidv7(), E2E_ADMIN_EMAIL]);
  await signIn(admin, E2E_ADMIN_EMAIL);
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Jordan Ledger', $2, true, 'staff', true) ON CONFLICT (email) DO NOTHING`, [uuidv7(), STAFF_EMAIL]);
  const staffContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
  const staff = await staffContext.newPage();
  await signIn(staff, STAFF_EMAIL);

  // Closed to everyone at the start: no entry, and the page does not exist.
  expect((await staff.goto("/receipts"))?.status()).toBe(404);

  // A year, then the list: preview first, nothing saved until asked.
  await admin.goto("/settings/receipts/accounts");
  await expect(admin.getByRole("heading", { name: "Receipts settings", level: 1 })).toBeVisible();
  await admin.getByRole("button", { name: "Add a year" }).click();
  await admin.getByLabel("Year", { exact: true }).fill("2027");
  await admin.getByRole("button", { name: "Add year" }).click();
  await expect(admin.getByTestId("chart-accounts")).toContainText("No accounts in 2027 yet");
  await admin.getByRole("button", { name: "Import" }).click();
  await admin.getByLabel("Or paste the list").fill(LIST);
  await admin.getByRole("button", { name: "Preview" }).click();
  await expect(admin.getByTestId("import-preview")).toContainText("Nothing is saved yet: 6 to add");
  await a11y(admin);
  await admin.getByRole("button", { name: "Save these changes" }).click();
  await expect(admin.getByTestId("account-row")).toHaveCount(6);

  // A list that would retire most of the year asks again.
  await admin.getByRole("button", { name: "Import" }).click();
  await admin.getByLabel("Or paste the list").fill("5000 People");
  await admin.getByLabel("Make 2027 match the list: add, rename and retire").check();
  await admin.getByRole("button", { name: "Preview" }).click();
  await expect(admin.getByRole("button", { name: "Save these changes" })).toBeDisabled();
  await admin.getByLabel(/more than half/).check();
  await expect(admin.getByRole("button", { name: "Save these changes" })).toBeEnabled();
  await admin.getByRole("button", { name: "Cancel" }).click();

  await admin.getByRole("button", { name: "Retire 5420" }).click();
  await expect(admin.getByTestId("account-row")).toHaveCount(5);
  await admin.getByLabel("Show retired (1)").check();
  await admin.getByRole("button", { name: "Bring back 5420" }).click();
  await expect(admin.getByRole("button", { name: "Retire 5420" })).toBeVisible();
  await admin.getByRole("button", { name: "Rename 5603" }).click();
  await admin.getByRole("textbox", { name: "Name" }).fill("Events and meals");
  await admin.getByRole("button", { name: "Save", exact: true }).click();
  await expect(admin.getByTestId("chart-accounts")).toContainText("Events and meals");
  await admin.getByRole("searchbox", { name: "Search accounts" }).fill("5050");
  await expect(admin.getByTestId("account-row")).toHaveCount(1);
  await admin.getByRole("searchbox", { name: "Search accounts" }).fill("");
  await a11y(admin);
  await shot(admin, "accounts-desktop");

  await admin.getByRole("link", { name: "Mileage rate" }).click();
  await admin.getByRole("button", { name: "Add a rate" }).click();
  await admin.getByLabel("Dollars a mile").fill("0.50");
  await admin.getByLabel("Starts").fill("2026-01-01");
  await admin.getByRole("button", { name: "Save rate" }).click();
  await expect(admin.getByTestId("rate-now")).toContainText("$0.50 a mile");
  await admin.getByRole("button", { name: "Still correct" }).click();
  await a11y(admin);
  await shot(admin, "mileage-desktop");

  await admin.getByRole("link", { name: "Who can use it" }).click();
  await expect(admin.getByRole("radio", { name: /Nobody/ })).toBeChecked();
  await a11y(admin);
  await shot(admin, "open-to-desktop");

  // The finance switch: the Staff person then sets receipts up, and only that.
  await admin.goto(`/settings/users/${(await pool.query(`SELECT id FROM "user" WHERE email = $1`, [STAFF_EMAIL])).rows[0].id}`);
  const financeSwitch = admin.getByRole("switch", { name: "Finance access" });
  await expect(financeSwitch).not.toBeChecked();
  await financeSwitch.click();
  await expect(financeSwitch).toBeChecked();
  await a11y(admin);
  await shot(admin, "finance-switch-desktop");

  const userUrl = admin.url();
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
  const phone = await phoneContext.newPage();
  await signIn(phone, E2E_ADMIN_EMAIL);
  await phone.goto(userUrl);
  await expect(phone.getByRole("switch", { name: "Finance access" })).toBeChecked();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "finance-switch-phone");
  await phoneContext.close();

  for (const [section, name] of [["accounts", "accounts-phone"], ["mileage", "mileage-phone"], ["access", "open-to-phone"]] as const) {
    await staff.goto(`/settings/receipts/${section}`);
    await expect(staff.getByRole("heading", { name: "Receipts settings", level: 1 })).toBeVisible();
    await a11y(staff);
    expect(await noHorizontalScroll(staff)).toBe(true);
    await shot(staff, name);
  }

  // Open to everyone: the Staff person gets the module; then it is closed again for the specs that follow.
  await staff.getByRole("radio", { name: /Everyone/ }).check();
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Receipts" })).toBeVisible();
  await staff.goto("/");
  await expect(staff.getByTestId("home-tile")).toContainText("Receipts");
  expect((await staff.goto("/receipts"))?.status()).toBe(200);

  await admin.goto(userUrl);
  await admin.getByRole("switch", { name: "Finance access" }).click();
  await expect(admin.getByRole("switch", { name: "Finance access" })).not.toBeChecked();
  await staff.goto("/settings/receipts");
  await expect(staff.getByRole("heading", { name: "Not allowed" })).toBeVisible();

  await clear(pool);
  await pool.end();
  await staffContext.close();
  await adminContext.close();
});
