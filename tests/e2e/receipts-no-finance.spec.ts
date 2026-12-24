import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.10: with nobody holding finance access, a made-up person sees nothing about finance or being paid back, on a
 * phone and a laptop; finance access brings it back. Set SHOTS to a folder to keep the pictures.
 */

const STAFF = "jordan.nofinance.e2e@example.org";
const FINANCE = "drew.nofinance.e2e@example.org";
const SHOTS = process.env.SHOTS;
const FORBIDDEN = /financ|paid back|pay me|pays? (you )?back|you’re paid|waiting to be paid/i;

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
  await pool.query(`UPDATE "user" SET finance_access = false, active = false WHERE email = $1`, [FINANCE]);
  await pool.query(`UPDATE "user" SET finance_access = true WHERE id = ANY($1)`, [held]);
  await pool.end();
});

test("receipts without Finance, and with it again", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = (
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Jordan Sample', $2, true, 'staff', true) ON CONFLICT (email) DO UPDATE SET active = true RETURNING id`,
      [uuidv7(), STAFF],
    )
  ).rows[0].id as string;
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone')`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 7000)`, [uuidv7()]);
  const year = Number(today.slice(0, 4));
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  const account = uuidv7();
  await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, '5120', 'Office supplies')`, [account, year]);
  // One paid back, one done, one handed in and waiting, one still to hand in: written straight in, as they were left.
  for (const [vendor, cents, state, paidBy] of [
    ["Paper Lane", 4210, "paid_back", "own"],
    ["Corner Hardware", 2999, "done", "church_card"],
    ["Maple Diner", 4188, "handed_in", "own"],
    ["Hillside Books", 1850, "to_hand_in", "own"],
  ] as const) {
    const id = uuidv7();
    await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, state, handed_in_at, draft) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 = 'to_hand_in' THEN NULL ELSE now() END, false)`, [id, staff, today, cents, vendor, paidBy, state]);
    await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, $4)`, [uuidv7(), id, account, cents]);
  }

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true })).newPage();
  const laptop = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  const shot = async (page: Page, name: string) => {
    if (!SHOTS) return;
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
    await page.screenshot({ path: `${SHOTS}/built-no-finance-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  };

  for (const [page, size] of [[phone, "phone"], [laptop, "laptop"]] as const) {
    await signIn(page, STAFF);
    await page.goto("/");
    await expect(page.getByTestId("home-receipts")).toContainText("Ready to hand in");
    await expect(page.getByTestId("home-spending")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(FORBIDDEN);
    // The whole of the card, where the line about being paid back was.
    await page.getByTestId("home-receipts").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(page, `home-${size}`);

    await page.goto("/receipts");
    await page.getByRole("button", { name: "Handed in", exact: true }).click();
    await expect(page.getByRole("button", { name: "Paid back" })).toHaveCount(0);
    await expect(page.getByTestId("receipt-row")).toHaveCount(3);
    await expect(page.getByTestId("receipt-row").filter({ hasText: "Handed in" })).toHaveCount(3);
    await expect(page.locator("body")).not.toContainText(FORBIDDEN);
    await expectNoSeriousA11yIssues(page);
    await shot(page, `my-receipts-${size}`);
  }

  // Finance access for one active person: the words and states are as they were.
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access) VALUES ($1, 'Drew Ledger', $2, true, 'staff', true, true) ON CONFLICT (email) DO UPDATE SET active = true, finance_access = true`,
    [uuidv7(), FINANCE],
  );
  await phone.goto("/receipts");
  await phone.getByRole("button", { name: "Paid back" }).click();
  await expect(phone.getByTestId("receipt-row")).toHaveCount(2);
  await phone.goto("/");
  await expect(phone.getByTestId("home-receipts")).toContainText("waiting to be paid back to you");
  await pool.end();
});
