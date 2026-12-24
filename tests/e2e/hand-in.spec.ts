import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_FILE_STORE_DIR } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.4: a made-up person hands in receipts and trips on a phone in two presses, finance sends a trip back and
 * marks the rest paid back, and the person sees both. Every person, account and amount is made up. Set SHOTS to a
 * folder to keep the pictures.
 */

const STAFF = "morgan.handin.e2e@example.org";
const FINANCE = "taylor.handin.e2e@example.org";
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
  // A sheet or button still fading in is read once it has arrived.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
};
/** The + in the middle of the tab bar sticks up above it; nothing of `locator` may sit under it. */
async function clearOfAddButton(page: Page, locator: Locator) {
  const plus = (await page.getByRole("button", { name: "Add a receipt or trip" }).boundingBox())!;
  const other = (await locator.boundingBox())!;
  expect(other.y + other.height).toBeLessThanOrEqual(plus.y);
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// The viewport, not the whole page, so the tab bar and the dark bar sit where they do on a phone.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-hand-in-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt_split", "receipt_file", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_settings"];
const clear = async (pool: Pool) => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};

/** The church's today, so that the seeded receipts fall in this month. */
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

/** A made-up picture of a receipt, drawn by the browser and kept where the server keeps files. */
async function picture(page: Page, lines: string[]): Promise<Buffer> {
  await page.setContent(`<body style="margin:0;width:360px;font:18px monospace;background:#fffdf8;padding:24px">${lines.map((l) => `<p>${l}</p>`).join("")}</body>`);
  return page.screenshot({ type: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 408, height: 560 } });
}

async function receipt(pool: Pool, owner: string, account: string | null, vendor: string, date: string, cents: number, paidBy = "church_card", jpeg?: Buffer): Promise<string> {
  const id = uuidv7();
  await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, draft) VALUES ($1, $2, $3, $4, $5, $6, false)`, [id, owner, date, cents, vendor, paidBy]);
  if (account) await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, $4)`, [uuidv7(), id, account, cents]);
  if (jpeg) {
    const key = `receipts/${crypto.randomUUID()}`;
    const file = path.join(E2E_FILE_STORE_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, jpeg);
    await writeFile(`${file}.json`, JSON.stringify({ contentType: "image/jpeg" }));
    await pool.query(
      `INSERT INTO receipt_file (id, receipt_id, kind, original_key, readable_key, media_type, size_bytes, sha256) VALUES ($1, $2, 'image', $3, $3, 'image/jpeg', $4, $5)`,
      [uuidv7(), id, key, jpeg.length, id],
    );
  }
  return id;
}

async function trip(pool: Pool, owner: string, date: string, miles: number, to: string, purpose: string) {
  await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, $3, $4, true, $5, 'Church', $6)`, [uuidv7(), owner, date, miles, purpose, to]);
}

test("hand in on a phone, finance sends a trip back and pays the rest", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = await person(pool, "Morgan Handley", STAFF);
  await person(pool, "Taylor Ledger", FINANCE, true);
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone')`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 7000)`, [uuidv7()]);
  const year = Number(today.slice(0, 4));
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  const account: Record<string, string> = {};
  for (const [number, name] of [["5120", "Office supplies"], ["5210", "Youth ministry"], ["5410", "Hospitality"]]) {
    account[number!] = uuidv7();
    await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, $3, $4)`, [account[number!], year, number, name]);
  }

  const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true };
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  const paper = await picture(page, ["PAPER LANE", "made up", "Paper 32.59", "Pens 6.29", "Tax 3.22", "TOTAL $42.10"]);
  await receipt(pool, staff, account["5120"]!, "Paper Lane", day(8), 4210, "church_card", paper);
  await receipt(pool, staff, account["5410"]!, "Maple Diner", day(7), 4188, "own", await picture(page, ["MAPLE DINER", "made up", "Lunch 38.00", "Tax 3.88", "TOTAL $41.88"]));
  await receipt(pool, staff, null, "Corner Hardware", day(6), 2999, "church_card");
  await trip(pool, staff, day(4), 620, "Lakeside Camp", "Camp visit");
  await trip(pool, staff, day(5), 450, "Maple Diner", "Youth lunch");

  await signIn(page, STAFF);
  // The dark bar on My receipts and on Mileage.
  await page.goto("/receipts");
  const bar = page.getByRole("region", { name: "To hand in" });
  await expect(bar).toContainText("5 to hand in · $128.95");
  await expect(bar).toContainText("1 needs an account");
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);
  await clearOfAddButton(page, bar);
  await shot(page, "bar-receipts-phone");
  await page.goto("/receipts/mileage");
  await expect(bar).toContainText("5 to hand in · $128.95");
  await shot(page, "bar-mileage-phone");

  // The card on Home.
  await page.goto("/");
  const card = page.getByTestId("home-receipts");
  await expect(card).toContainText("Ready to hand in");
  await expect(card).toContainText("$128.95");
  await a11y(page);
  await card.scrollIntoViewIfNeeded();
  await shot(page, "home-phone");

  // One receipt can be handed in from its own sheet, as in the old app; one with no account cannot yet. Then undone.
  await page.goto("/receipts");
  const sheet = page.getByTestId("receipt-sheet");
  await page.getByRole("button", { name: "Not handed in. More for Corner Hardware" }).click();
  await expect(sheet.getByRole("button", { name: "Handed in", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Not handed in. More for Paper Lane" }).click();
  await a11y(page);
  await shot(page, "sheet-phone");
  await sheet.getByRole("button", { name: "Handed in", exact: true }).click();
  await expect(bar).toContainText("4 to hand in · $86.85");
  await page.goto("/receipts/hand-in");
  await page.getByTestId("waiting-hand-in").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("waiting-hand-in")).toHaveCount(0);

  // Two presses: the bar, then the big button. The one with no account gets it in its row and ticks itself.
  await page.goto("/receipts");
  await bar.getByRole("link", { name: "Hand in" }).click();
  await expect(page.getByRole("heading", { name: "Hand in", level: 1 })).toBeVisible();
  const big = page.getByRole("button", { name: /^Hand in · / });
  await expect(big).toHaveText("Hand in · 4 items · $98.96");
  await expect(page.getByText("1 receipt needs an account. Pick one below, or hand it in later.")).toBeVisible();
  await a11y(page);
  expect(await noHorizontalScroll(page)).toBe(true);
  await clearOfAddButton(page, page.getByTestId("hand-in-split"));
  await shot(page, "screen-phone");
  await page.getByRole("button", { name: "Choose an account for Corner Hardware: choose" }).click();
  await page.getByTestId("account-dialog").getByRole("button", { name: /5210 Youth ministry/ }).click();
  await expect(big).toHaveText("Hand in · 5 items · $128.95");
  await expect(page.getByTestId("hand-in-split")).toHaveText("Church card $72.09 · Pay me back $41.88 · Mileage $14.98");
  await shot(page, "ready-phone");

  await big.click();
  await expect(page.getByTestId("handed-in")).toContainText("Handed in 5 items · $128.95");
  await a11y(page);
  await shot(page, "done-phone");

  // The one just made is not listed a second time.
  await expect(page.getByTestId("waiting-hand-in")).toHaveCount(0);

  // Undo takes it all back; then hand it in again.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(big).toHaveText("Hand in · 5 items · $128.95");
  await big.click();
  await expect(page.getByTestId("handed-in")).toContainText("Handed in 5 items");

  // Each shows Handed in on all three pages, and there is nothing left to hand in.
  await page.goto("/receipts");
  await expect(bar).toHaveCount(0);
  await page.getByRole("button", { name: "Handed in", exact: true }).click();
  await expect(page.getByTestId("receipt-row")).toHaveCount(3);
  await expect(page.getByTestId("receipt-row").first()).toContainText("Handed in");
  await page.goto("/receipts/mileage");
  await expect(page.getByTestId("trip-row")).toHaveCount(2);
  await expect(page.getByTestId("trip-row").first()).toContainText("Handed in");
  await page.getByTestId("trip-row").first().getByRole("link").click();
  await expect(page.getByText("This trip has been handed in")).toBeVisible();

  // Finance, on a desktop: opens the hand-in, sends a trip back with a note, marks the rest paid back.
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const books = await desk.newPage();
  await signIn(books, FINANCE);
  await books.goto("/");
  await expect(books.getByTestId("home-receipts")).toContainText("1 hand-in waiting for finance");

  // Story 19.6: on a phone Finance leaves the bottom bar and is a row at the top of My receipts.
  const pocket = await browser.newContext({ ...phone, storageState: await desk.storageState() });
  const small = await pocket.newPage();
  await small.goto("/receipts");
  await expect(small.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(["Home", "Receipts", "Spending", "Mileage"]);
  await expect(small.getByTestId("finance-link")).toContainText("1 hand-in waiting");
  await a11y(small);
  await small.getByTestId("finance-link").click();
  await expect(small).toHaveURL(/\/receipts\/finance$/);
  await pocket.close();
  await books.goto("/receipts/finance");
  const row = books.getByTestId("finance-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Morgan Handley");
  await expect(row).toContainText("Pay back $56.86");
  await a11y(books);
  await shot(books, "finance-desktop");
  await row.getByRole("link", { name: /Morgan Handley/ }).first().click();
  await expect(books.getByTestId("finance-receipt")).toHaveCount(3);
  await expect(books.getByTestId("finance-trip")).toHaveCount(2);
  await expect(books.getByTestId("finance-totals")).toContainText("$128.95");
  await a11y(books);
  await shot(books, "finance-one-desktop");
  // The PDF and the spreadsheet come down.
  for (const [name, type] of [["Open PDF", "application/pdf"], ["Spreadsheet", "spreadsheetml"], ["CSV", "text/csv"]] as const) {
    const href = await books.getByRole("link", { name, exact: true }).getAttribute("href");
    const got = await books.request.get(href!);
    expect(got.status()).toBe(200);
    expect(got.headers()["content-type"]).toContain(type);
    expect((await got.body()).length).toBeGreaterThan(100);
  }
  await books.getByRole("button", { name: /^Send back: the trip on/ }).first().click();
  const dialog = books.getByTestId("send-back");
  await dialog.getByLabel("What needs fixing?").fill("Which camp was this?");
  await dialog.getByRole("button", { name: "Send it back" }).click();
  await expect(books.getByTestId("finance-trip")).toHaveCount(1);
  await books.getByRole("button", { name: "Mark paid back: Morgan Handley" }).click();
  await expect(books.getByRole("button", { name: "Undo: Morgan Handley" })).toBeVisible();
  await books.goto("/receipts/finance?view=done");
  await expect(books.getByTestId("finance-row")).toContainText("by Taylor Ledger");
  await desk.close();

  // The person sees both: the trip back with its note, everything else paid back or done.
  await page.goto("/");
  await expect(card).toContainText("A trip was sent back");
  await expect(card).toContainText("Which camp was this?");
  await page.goto("/receipts/mileage");
  await expect(page.getByTestId("trip-row").filter({ hasText: "Which camp was this?" })).toHaveCount(1);
  await expect(page.getByTestId("trip-row").filter({ hasText: "Paid back" })).toHaveCount(1);
  await expect(bar).toContainText("1 to hand in");
  await shot(page, "sent-back-phone");
  await page.goto("/receipts");
  await page.getByRole("button", { name: "Paid back", exact: false }).first().click();
  await expect(page.getByTestId("receipt-row").first()).toBeVisible();

  await clear(pool);
  await pool.end();
  await context.close();
});
