import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.12, part A: with Finance not in use, what was handed in is corrected and put back, the list is filtered,
 * kept, handed in and downloaded, Home shows the latest, a new trip knows where it is, and Spending takes one's own
 * dates. Every person, shop and place is made up. Set SHOTS to a folder to keep the pictures.
 */

const STAFF = "robin.rest.e2e@example.org";
const SHOTS = process.env.SHOTS;

async function signIn(page: Page, email: string) {
  const sent = async () => {
    const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
    return text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; text: string }).filter((m) => m.to === email);
  };
  const before = (await sent()).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await sent()).length).toBeGreaterThan(before);
  await page.goto((await sent()).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0]);
  await expect(page).toHaveURL(/\/(roles)?$/);
}

const TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt_split", "receipt_file", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_settings"];
const clear = async (pool: Pool) => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());

/** Who had finance access before, to give it back to them afterwards. */
let held: string[] = [];
test.beforeAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  held = (await pool.query(`UPDATE "user" SET finance_access = false WHERE finance_access RETURNING id`)).rows.map((r) => r.id as string);
  await pool.end();
});
test.afterAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  await pool.query(`UPDATE "user" SET finance_access = true WHERE id = ANY($1)`, [held]);
  await pool.end();
});

const HERE = { label: "Example Library, 5 Sample Street", lat: 39.7, lon: -89.6 };

test("the rest of what the old app did", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = (
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Robin Sample', $2, true, 'staff', true) ON CONFLICT (email) DO UPDATE SET active = true RETURNING id`,
      [uuidv7(), STAFF],
    )
  ).rows[0].id as string;
  await pool.query(`DELETE FROM receipt_person`);
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone')`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 7000)`, [uuidv7()]);
  const year = Number(today.slice(0, 4));
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  const account = uuidv7();
  await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, '5120', 'Office supplies')`, [account, year]);
  for (const [vendor, cents, draft] of [
    ["Paper Lane", 4210, false],
    ["Corner Hardware", 2999, false],
    ["Maple Diner", 4188, false],
    ["Hillside Books", 1850, true],
  ] as const) {
    const id = uuidv7();
    await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, draft) VALUES ($1, $2, $3, $4, $5, 'own', $6)`, [id, staff, today, cents, vendor, draft]);
    await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, $4)`, [uuidv7(), id, account, cents]);
  }

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: HERE.lat, longitude: HERE.lon } })).newPage();
  const laptop = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  // No map service in the test.
  await phone.route("**/receipts/mileage/lookup", async (route) => {
    const { kind } = route.request().postDataJSON() as { kind: string };
    await route.fulfill({ json: { ok: true, data: kind === "here" ? HERE : kind === "route" ? { miles: 3.2 } : [] } });
  });
  const shot = async (page: Page, name: string) => {
    if (!SHOTS) return;
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
    await page.screenshot({ path: `${SHOTS}/built-rest-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  };
  const sizes = [[phone, "phone"], [laptop, "laptop"]] as const;
  for (const [page] of sizes) await signIn(page, STAFF);

  for (const [page, size] of sizes) {
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Latest receipts" })).toContainText("Maple Diner");
    await expect(page.getByRole("region", { name: "Needs checking" })).toContainText("Hillside Books");
    await page.getByRole("region", { name: "Latest receipts" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(page, `home-${size}`);
  }

  // Filter, keep it by name, hand in the whole list.
  await phone.goto("/receipts");
  await phone.getByRole("button", { name: /^Filters/ }).click();
  const sheet = phone.getByTestId("filter-sheet");
  await sheet.getByRole("button", { name: "This year" }).click();
  await sheet.getByLabel("Least amount").fill("20");
  await shot(phone, "filters-phone");
  await sheet.getByRole("button", { name: "Show" }).click();
  await expect(phone.getByTestId("receipt-row")).toHaveCount(3);
  await phone.getByRole("button", { name: "Save filter" }).click();
  await phone.getByTestId("save-filter").getByLabel("Name").fill("Over twenty");
  await phone.getByTestId("save-filter").getByRole("button", { name: "Save", exact: true }).click();
  await expect(phone.getByTestId("saved-filters")).toContainText("Over twenty");
  await expectNoSeriousA11yIssues(phone);
  await shot(phone, "list-phone");
  await phone.getByRole("button", { name: "Mark 3 handed in" }).click();
  await phone.getByTestId("hand-in-list").getByRole("button", { name: "Mark handed in" }).click();
  await expect(phone.getByText("No receipts match these filters")).toBeVisible();

  // Kept: it is there after a reload, and on the laptop.
  await laptop.goto("/receipts?all=1");
  await expect(laptop.getByTestId("receipt-row")).toHaveCount(4);
  await laptop.getByRole("button", { name: "Over twenty", exact: true }).click();
  await laptop.getByRole("button", { name: "Handed in", exact: true }).click();
  await expect(laptop.getByTestId("receipt-row")).toHaveCount(3);
  await laptop.getByRole("button", { name: "Download this list" }).click();
  const csvHref = await laptop.getByTestId("download-list").getByRole("link", { name: "CSV" }).getAttribute("href");
  expect(await (await laptop.request.get(csvHref!)).text()).toContain("Corner Hardware");
  await shot(laptop, "download-laptop");
  await laptop.getByTestId("download-list").getByRole("button", { name: "Close" }).last().click();
  await shot(laptop, "list-laptop");

  // Correct one that was handed in, then put it back.
  for (const [page, size] of sizes) {
    await page.goto("/receipts?all=1");
    await page.getByRole("link", { name: /^Paper Lane/ }).first().click();
    await expect(page.getByTestId("correcting")).toContainText("A PDF already made or emailed doesn’t change.");
    await expectNoSeriousA11yIssues(page);
    await shot(page, `correct-${size}`);
  }
  await laptop.getByLabel("Where").fill("Paper Lane Supply");
  await laptop.getByRole("button", { name: "Save", exact: true }).click();
  await expect(laptop).toHaveURL(/\/receipts$/);
  await phone.reload();
  await phone.getByRole("button", { name: "Put back to not handed in" }).click();
  await expect(phone.getByTestId("correcting")).toHaveCount(0);

  // A new trip offers where the phone is, and the person's own places come first.
  await phone.goto("/receipts/mileage/new");
  await expect(phone.getByRole("button", { name: "Here · Example Library" }).first()).toBeVisible();
  await shot(phone, "trip-here-phone");
  await phone.getByRole("button", { name: "Here · Example Library" }).first().click();
  await expect(phone.getByRole("button", { name: "Change From" })).toBeVisible();

  for (const [page, size] of sizes) {
    await page.goto("/receipts/spending?period=custom");
    const dates = page.getByTestId("spending-dates");
    await dates.getByLabel("From").fill(`${year}-01-01`);
    await dates.getByRole("button", { name: "Show spending" }).click();
    await expect(page.getByText(/^From Jan 1, /)).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await shot(page, `spending-${size}`);
  }
  await pool.end();
});
