import { stat } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_FILE_STORE_DIR } from "../../playwright.config";
import { printKeyOf } from "../../data/receipts/model";
import { expectNoSeriousA11yIssues } from "./axe";
import { signIn } from "./sign-in-by-link";

/**
 * Story 21.2: a phone adds a made-up receipt, checks and saves it; then one with no connection, which uploads later.
 * Every person, shop and amount is made up, the pictures are drawn here, and the reading is the fake one. Set SHOTS to
 * a folder to keep the pictures.
 */

const EMAIL = "riley.shoebox.e2e@example.org";
const SHOTS = process.env.SHOTS;

const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  // A dialog still fading in reads as low contrast.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// The viewport, not the whole page, so that the fixed bars sit where they do on the screen.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/built-add-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const receiptHtml = (lines: [string, string][], total: string) => `
  <body style="margin:0;background:#fff;font:20px monospace;color:#222;padding:32px">
    <h2 style="text-align:center;margin:0">PAPER LANTERN SUPPLY</h2>
    <p style="text-align:center">12/08/2026 &middot; made up</p><hr>
    ${lines.map(([what, amount]) => `<p style="display:flex;justify-content:space-between"><span>${what}</span><span>${amount}</span></p>`).join("")}
    <hr><p style="display:flex;justify-content:space-between;font-weight:bold"><span>TOTAL</span><span>${total}</span></p>
    <p>VISA ************4242</p>
  </body>`;

/** A receipt drawn by the browser, as a photo or as a PDF. */
async function draw(browser: Browser, seed: number, as: "jpeg" | "pdf") {
  const context = await browser.newContext({ viewport: { width: 520, height: 720 } });
  const page = await context.newPage();
  await page.setContent(receiptHtml([["Paper, 10 pack", "32.99"], [`Pens, box ${seed}`, "6.29"], ["Tax", "2.82"]], "$42.10"));
  const buffer = as === "jpeg" ? await page.screenshot({ type: "jpeg", quality: 85 }) : await page.pdf({ width: "520px", height: "720px", printBackground: true });
  await context.close();
  return { name: `receipt-${seed}.${as === "jpeg" ? "jpg" : "pdf"}`, mimeType: as === "jpeg" ? "image/jpeg" : "application/pdf", buffer };
}

const TABLES = ["receipt_account_choice", "receipt", "receipt_account", "receipt_chart_year", "receipt_settings"];
async function clear(pool: Pool) {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
}

// Also after a failure: the other receipt spec deletes the chart, which saved receipts would hold.
test.afterAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  await pool.end();
});

test("a phone adds a receipt, checks and saves it, also with no connection", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES (2026)`);
  for (const [number, name] of [["5120", "Children's supplies"], ["5420", "Office supplies"], ["5600", "Hospitality"]]) {
    await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, 2026, $2, $3)`, [uuidv7(), number, name]);
  }
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, receipts_level) VALUES ($1, 'Riley Shoebox', $2, true, 'staff', true, 'own') ON CONFLICT (email) DO NOTHING`, [uuidv7(), EMAIL]);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
  let page = await context.newPage();
  await signIn(page, EMAIL);
  await page.goto("/receipts");
  await expect(page.getByRole("heading", { name: "Receipts", level: 1 })).toBeVisible();
  await a11y(page);

  await page.getByRole("button", { name: "Add a receipt or trip" }).click();
  await expect(page.getByTestId("quick-add-dialog")).toBeVisible();
  await shot(page, "adding-phone");
  await page.getByTestId("quick-camera").setInputFiles(await draw(browser, 1, "jpeg"));

  await expect(page).toHaveURL(/\/receipts\/check\//);
  await expect(page.getByText("We read this receipt.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Where")).toHaveValue("Paper Lantern Supply");
  await expect(page.getByLabel("Total")).toHaveValue("42.10");
  await expect(page.getByTestId("account-button")).toContainText("5420");
  await expect(page.getByRole("img", { name: "Receipt page 1" })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await a11y(page);
  await shot(page, "checking-phone");
  if (SHOTS) {
    // The foot of the form, where the old app has Save.
    await page.getByRole("button", { name: "Save", exact: true }).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    await page.screenshot({ path: `${SHOTS}/built-add-checking-lower-phone.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  }

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/receipts$/);
  await expect(page.getByTestId("saved-message")).toHaveText("Receipt saved");
  await expect(page.getByTestId("receipt-row")).toContainText(["5420 Office supplies"]);
  await expect(page.getByTestId("list-total")).toHaveText("1 receipt · $42.10");

  // No signal: the photo waits on the phone, even with the page closed, and goes up later.
  const second = await draw(browser, 2, "jpeg");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Add a receipt or trip" }).click();
  await page.getByTestId("quick-camera").setInputFiles(second);
  await expect(page.getByTestId("quick-add-dialog")).toContainText("saved on this phone");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByTestId("waiting-upload")).toContainText("Uploads when you’re back online");
  await shot(page, "offline-phone");
  await page.close();
  await context.setOffline(false);
  page = await context.newPage();
  // Story 21.12: it goes from any page, here Home, not only from My receipts.
  const mine = async () => (await pool.query(`SELECT count(*)::int AS n FROM receipt_file f JOIN receipt r ON r.id = f.receipt_id JOIN "user" u ON u.id = r.owner_id WHERE u.email = $1`, [EMAIL])).rows[0].n as number;
  expect(await mine()).toBe(1);
  await page.goto("/");
  await expect.poll(mine, { timeout: 20_000 }).toBe(2);
  await page.goto("/receipts");
  await expect(page.getByText("needs review")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeVisible();
  await expect(page.getByTestId("waiting-upload")).toHaveCount(0);
  await expect(page.getByTestId("receipt-row")).toHaveCount(2);

  // Story 21.12: the phone made each photo a smaller copy to print, also the one that had waited.
  const photos = (await pool.query(`SELECT f.readable_key AS key FROM receipt_file f JOIN receipt r ON r.id = f.receipt_id JOIN "user" u ON u.id = r.owner_id WHERE u.email = $1`, [EMAIL])).rows as { key: string }[];
  expect(photos).toHaveLength(2);
  for (const { key } of photos) {
    const size = async (k: string) => (await stat(`${E2E_FILE_STORE_DIR}/${k}`)).size;
    expect(await size(printKeyOf(key))).toBeLessThan(await size(key));
  }

  // The same file again: said, with the earlier one to look at, and both can be kept.
  await page.getByRole("button", { name: "Add a receipt or trip" }).click();
  await page.getByTestId("quick-files").setInputFiles(second);
  await expect(page).toHaveURL(/\/receipts\/check\//);
  await expect(page.getByTestId("same-file")).toBeVisible();
  // "More details" opens by itself when something in it wants checking, which is known once it has been read.
  await expect(page.getByText("We read this receipt.", { exact: false })).toBeVisible({ timeout: 20_000 });
  const discard = page.getByRole("button", { name: "Discard" });
  // Open, not visible: it eases open (story 19.14), and a press in that moment would close it.
  if (!(await page.locator("details", { has: page.locator("summary", { hasText: "More details" }) }).evaluate((el) => (el as HTMLDetailsElement).open))) await page.getByText("More details", { exact: false }).click();
  await discard.click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/receipts$/);
  await expect(page.getByTestId("receipt-row")).toHaveCount(2);
  await expect.poll(async () => (await page.getByTestId("receipt-row").allTextContents()).filter((t) => t.includes("Paper Lantern")).length).toBe(2);
  expect(await noHorizontalScroll(page)).toBe(true);
  // Inside Receipts the tab bar holds the module's pages, as the menu lists them.
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Mileage" })).toBeVisible();
  await a11y(page);
  await shot(page, "my-receipts-phone");

  // A row's state opens its actions: paid with is changed there, and Delete asks first.
  await page.getByRole("button", { name: /More for Paper Lantern/ }).click();
  const sheet = page.getByTestId("receipt-sheet");
  await a11y(page);
  await shot(page, "sheet-phone");
  await sheet.getByRole("button", { name: "My own money" }).click();
  await expect(sheet.getByRole("button", { name: "My own money" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(sheet).toContainText("Delete this receipt?");
  await sheet.getByRole("button", { name: "Keep" }).click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Pay me back")).toBeVisible();
  await page.getByRole("link", { name: /^Paper Lantern/ }).filter({ hasNotText: "needs review" }).first().click();
  await expect(page.getByRole("heading", { name: "Edit receipt" })).toBeVisible();
  await a11y(page);
  await shot(page, "edit-phone");
  // It holds one page, so eight more are one too many: none is sent, and the file refused anyway is still named.
  await page.getByRole("button", { name: "Add another photo or page" }).click();
  const pages = Array.from({ length: 8 }, (_, i) => ({ ...second, name: `page-${i + 2}.jpg` }));
  await page.getByTestId("receipt-files").setInputFiles([...pages, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("made up") }]);
  const dialog = page.getByTestId("add-receipt-dialog");
  await expect(dialog.getByRole("alert")).toContainText("A receipt holds up to 8 files.");
  await expect(dialog.getByRole("alert")).toContainText("notes.txt:");
  expect(await mine()).toBe(2);
  await a11y(page);
  await shot(page, "too-many-phone");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "Back" }).click();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByTestId("filter-sheet").getByLabel("Paid with").selectOption("church_card");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page.getByText("No receipts match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Filters (1)" }).click();
  await page.getByRole("button", { name: "Clear filters" }).click();

  // A waiting photo whose receipt was deleted meanwhile leaves the phone, with nothing said.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Add a receipt or trip" }).click();
  await page.getByTestId("quick-camera").setInputFiles(second);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByTestId("waiting-upload")).toHaveCount(1);
  await page.route("**/receipts/upload", (route) => route.fulfill({ status: 410, json: { ok: false, error: { code: "deleted", message: "This receipt was deleted." } } }));
  await context.setOffline(false);
  await expect(page.getByTestId("waiting-upload")).toHaveCount(0);
  await expect(page.getByText("This receipt was deleted.")).toHaveCount(0);
  await page.unroute("**/receipts/upload");

  // A laptop: a PDF's pages are drawn in the browser.
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const laptop = await desktop.newPage();
  await signIn(laptop, EMAIL);
  await laptop.goto("/receipts");
  await expect(laptop.getByRole("heading", { name: "My receipts", level: 1 })).toBeVisible();
  await a11y(laptop);
  await shot(laptop, "my-receipts-desktop");
  await laptop.getByRole("button", { name: "Add a receipt" }).click();
  await shot(laptop, "adding-desktop");
  await laptop.getByTestId("receipt-files").setInputFiles(await draw(browser, 3, "pdf"));
  await expect(laptop).toHaveURL(/\/receipts\/check\//);
  await expect(laptop.getByRole("img", { name: "PDF page 1" })).toBeVisible({ timeout: 30_000 });
  await expect(laptop.getByText("We read this receipt.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await laptop.getByRole("button", { name: /^Account:/ }).click();
  await expect(laptop.getByTestId("account-dialog")).toContainText("Suggested");
  await a11y(laptop);
  await laptop.getByLabel("Search accounts by number or name").fill("hosp");
  await laptop.getByTestId("account-dialog").getByRole("button", { name: /5600 Hospitality/ }).click();
  await laptop.getByRole("button", { name: "Split across accounts" }).click();
  await laptop.getByLabel("Amount, part 1").fill("40");
  await laptop.getByRole("button", { name: /^Account, part 2/ }).click();
  await laptop.getByTestId("account-dialog").getByRole("button", { name: /5120/ }).first().click();
  await laptop.getByLabel("Amount, part 2").fill("2");
  await laptop.getByRole("button", { name: "Save", exact: true }).click();
  await expect(laptop.locator("#splits-error")).toContainText("The split adds up to $42.00 but the total is $42.10.");
  await laptop.getByLabel("Amount, part 2").fill("2.10");
  await expect(laptop.getByText("Split adds up to the total.")).toBeVisible();
  await a11y(laptop);
  await shot(laptop, "checking-desktop");
  await laptop.getByRole("button", { name: "Save", exact: true }).click();
  await expect(laptop).toHaveURL(/\/receipts$/);
  await expect(laptop.getByTestId("receipt-row").filter({ hasText: "Split: 5600, 5120" })).toBeVisible();

  await pool.end();
  await desktop.close();
  await context.close();
});
