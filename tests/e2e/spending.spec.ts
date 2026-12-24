import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Stories 21.5 and 21.8: a made-up person looks at their spending on a phone and switches the page to Everyone; someone
 * with finance access sees it by person. Every person, account and amount is made up. Set SHOTS to a folder to keep the
 * pictures.
 */

const STAFF = "quinn.spending.e2e@example.org";
const OTHER = "harper.spending.e2e@example.org";
const FINANCE = "casey.spending.e2e@example.org";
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

const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// A taller window of the same width, not the whole page, so the tab bar stays at the foot.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
  await page.screenshot({ path: `${SHOTS}/built-spending-switch-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  await page.setViewportSize(size);
};
/** Whose spending is chosen, and that every amount shown adds up to the total under the lines. */
const whose = (page: Page, name: "Mine" | "Everyone") => expect(page.getByRole("group", { name: "Whose spending" }).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
async function addsUp(page: Page, total: string) {
  const cents = async (text: string) => Math.round(Number(text.replace(/[$,]/g, "")) * 100);
  await expect(page.getByTestId("spending-sum")).toContainText(total);
  const shown = await Promise.all((await page.getByTestId("spending-amount").allTextContents()).map(cents));
  expect(shown.reduce((sum, c) => sum + c, 0)).toBe(await cents(total));
}

const TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_settings"];
const clear = async (pool: Pool) => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};

/** The church's today, so that the seeded receipts fall in "This month" and the one before. */
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const day = (n: number) => `${today.slice(0, 8)}${String(n).padStart(2, "0")}`;

async function person(pool: Pool, name: string, email: string, finance = false): Promise<string> {
  const made = await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access) VALUES ($1, $2, $3, true, 'staff', true, $4)
     ON CONFLICT (email) DO UPDATE SET finance_access = $4, active = true RETURNING id`,
    [uuidv7(), name, email, finance],
  );
  return made.rows[0].id;
}

async function receipt(pool: Pool, owner: string, account: string, vendor: string, date: string, cents: number) {
  const id = uuidv7();
  await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, draft) VALUES ($1, $2, $3, $4, $5, false)`, [id, owner, date, cents, vendor]);
  await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, $4)`, [uuidv7(), id, account, cents]);
}

test("spending by account: one switch for mine and everyone, and finance by person", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = await person(pool, "Quinn Tally", STAFF);
  const other = await person(pool, "Harper Sums", OTHER);
  const finance = await person(pool, "Casey Books", FINANCE, true);
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone')`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 5000)`, [uuidv7()]);
  const year = Number(today.slice(0, 4));
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  const account: Record<string, string> = {};
  for (const [number, name] of [["5120", "Office supplies"], ["5210", "Youth ministry"], ["5410", "Hospitality"], ["5600", "Facilities"]]) {
    account[number!] = uuidv7();
    await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, $3, $4)`, [account[number!], year, number, name]);
  }
  await receipt(pool, staff, account["5210"]!, "Corner Market", day(2), 8640);
  await receipt(pool, staff, account["5210"]!, "Maple Diner", day(5), 12790);
  await receipt(pool, staff, account["5410"]!, "Sunrise Bakery", day(3), 16375);
  await receipt(pool, staff, account["5120"]!, "Paper Lane", day(4), 7109);
  await receipt(pool, other, account["5210"]!, "Lakeside Camp Store", day(1), 117215);
  await receipt(pool, other, account["5600"]!, "Hilltop Hardware", day(2), 4820);
  await receipt(pool, finance, account["5120"]!, "Paper Lane", day(6), 2315);
  for (const owner of [staff, other]) {
    await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip) VALUES ($1, $2, $3, 1240, true)`, [uuidv7(), owner, day(3)]);
  }

  const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true };
  const laptop = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: SHOTS ? 2 : 1 };

  const context = await browser.newContext(phone);
  const page = await context.newPage();
  await signIn(page, STAFF);
  await page.goto("/receipts/spending?period=this_month");
  await expect(page.getByRole("heading", { name: "Spending", level: 1 })).toBeVisible();
  await expect(page.getByTestId("spending-total")).toHaveText("$461.54");
  await expect(page.getByTestId("spending-row")).toHaveCount(4);
  await expect(page.getByTestId("spending-detail")).toHaveCount(0);
  await expect(page.getByText("Facilities")).toHaveCount(0);
  const tabs = page.getByRole("navigation", { name: "Sections" });
  await expect(tabs.getByRole("link", { name: "Spending" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Receipts" })).not.toHaveAttribute("aria-current", "page");
  await whose(page, "Mine");
  await addsUp(page, "$461.54");
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);
  await shot(page, "mine-phone");

  // Story 19.6: Home's card agrees with this page, is the person's own, and opens it.
  await page.goto("/");
  const glance = page.getByTestId("home-spending");
  await expect(glance.getByTestId("home-spending-month")).toHaveText("$461.54");
  await expect(glance.getByTestId("home-spending-line")).toHaveCount(4);
  await expect(glance).not.toContainText("Facilities");
  const yearLine = (await glance.getByTestId("home-spending-year").textContent())!.replace(" this year", "");
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);
  // The whole card is the link, not only its words.
  await glance.getByTestId("home-spending-month").click({ force: true });
  await expect(page).toHaveURL(/\/receipts\/spending\?period=this_month$/);
  await page.goto("/receipts/spending?period=this_year");
  await expect(page.getByTestId("spending-total")).toHaveText(yearLine);
  await page.goto("/receipts/spending?period=this_month");

  await page.getByTestId("spending-row").filter({ hasText: "Youth ministry" }).click();
  await expect(page.getByTestId("spending-receipt")).toHaveCount(2);
  await expect(page.getByTestId("spending-figure")).toHaveText("$214.30");
  await expect(page.getByTestId("spending-total")).toHaveText("$214.30");
  await expect(page.getByTestId("spending-receipt").first()).toHaveAttribute("href", /^\/receipts\/check\/[0-9a-f-]{36}$/);
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);

  // One switch changes the whole page, and the open line with it.
  await page.getByRole("link", { name: "Everyone" }).click();
  await expect(page).toHaveURL(/category=5210&view=everyone$/);
  await expect(page.getByTestId("spending-figure")).toHaveText("$1,386.45");
  await expect(page.getByTestId("spending-yours")).toContainText("$214.30");
  await expect(page.getByTestId("spending-receipt")).toHaveCount(0);

  // Closing the line keeps the choice.
  await page.getByTestId("spending-row").filter({ hasText: "Youth ministry" }).click();
  await expect(page.getByTestId("spending-detail")).toHaveCount(0);
  await expect(page).toHaveURL(/\/receipts\/spending\?period=this_month&view=everyone$/);
  await whose(page, "Everyone");
  // Only the categories Quinn has spent in: no mileage, no one else's category, no names.
  await expect(page.getByTestId("spending-row")).toHaveCount(3);
  await expect(page.getByTestId("spending-total")).toHaveText("$1,644.44");
  await addsUp(page, "$1,644.44");
  await expect(page.getByTestId("spending-explained")).toHaveText("All staff, in the categories you’ve spent in.");
  await expect(page.getByTestId("spending-row").filter({ hasText: "Youth ministry" })).toContainText("yours $214.30");
  await expect(page.getByTestId("spending-people")).toHaveCount(0);
  expect(await page.content()).not.toMatch(/Harper|Lakeside|Hilltop|Facilities/);
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);
  await shot(page, "everyone-phone");

  // The narrowest phone: the switch fits, beside the period.
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await noHorizontalScroll(page)).toBe(true);
  const dates = (await page.getByText(/^\w{3} 1.+\d{4}$/).boundingBox())!;
  const control = (await page.getByRole("group", { name: "Whose spending" }).boundingBox())!;
  expect(control.x).toBeGreaterThan(dates.x + dates.width);
  expect(Math.abs(control.y + control.height / 2 - (dates.y + dates.height / 2))).toBeLessThan(8);
  await page.setViewportSize(phone.viewport);

  await page.getByRole("navigation", { name: "Time frame" }).getByRole("link", { name: "Last year" }).click();
  await expect(page).toHaveURL(/\/receipts\/spending\?period=last_year&view=everyone$/);
  await expect(page.getByText("No categories of yours in this time frame")).toBeVisible();
  await page.getByRole("link", { name: "Mine" }).click();
  await expect(page.getByText("Nothing in this time frame")).toBeVisible();

  // Edited by hand: someone else's category and mileage answer as a category that does not exist.
  for (const category of ["5600", "9999", "mileage"]) {
    await page.goto(`/receipts/spending?period=this_month&category=${category}&view=everyone`);
    await expect(page).toHaveURL(/\/receipts\/spending\?period=this_month&view=everyone$/);
    await expect(page.getByTestId("spending-total")).toHaveText("$1,644.44");
    expect(await page.content()).not.toMatch(/Harper|Facilities/);
  }

  const wide = await browser.newContext({ ...laptop, storageState: await context.storageState() });
  const desk = await wide.newPage();
  await desk.goto("/receipts/spending?period=this_month");
  await expect(desk.getByTestId("spending-total")).toHaveText("$461.54");
  await a11y(desk);
  await shot(desk, "mine-desktop");
  await desk.getByRole("link", { name: "Everyone" }).click();
  await expect(desk.getByTestId("spending-total")).toHaveText("$1,644.44");
  await expect(desk.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Spending" })).toHaveAttribute("aria-current", "page");
  expect(await noHorizontalScroll(desk)).toBe(true);
  await a11y(desk);
  await shot(desk, "everyone-desktop");

  for (const [options, name] of [[phone, "phone"], [laptop, "desktop"]] as const) {
    const books = await browser.newContext(options);
    const view = await books.newPage();
    await signIn(view, FINANCE);
    // Every category and all mileage, in one list.
    await view.goto("/receipts/spending?period=this_month&view=everyone");
    await expect(view.getByTestId("spending-row")).toHaveCount(5);
    await addsUp(view, "$1,717.44");
    await view.getByTestId("spending-row").filter({ hasText: "Youth ministry" }).click();
    await expect(view.getByTestId("spending-people")).toContainText("Harper Sums");
    await expect(view.getByTestId("spending-figure")).toHaveText("$1,386.45");
    await a11y(view);
    expect(await noHorizontalScroll(view)).toBe(true);
    await shot(view, `finance-${name}`);
    await books.close();
  }

  await clear(pool);
  await pool.end();
  await wide.close();
  await context.close();
});
