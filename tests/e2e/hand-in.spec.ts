import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { signIn } from "./sign-in-by-link";
import { SHOTS, a11y, clearOfAddButton, noHorizontalScroll, shot, clear, today, day, person, picture, receipt, addFile, trip } from "./hand-in-setup";
import { checkViewer } from "./hand-in-viewer";

/**
 * Story 21.4: a made-up person hands in receipts and trips on a phone in two presses, finance sends a trip back and
 * marks the rest paid back, and the person sees both. Every person, account and amount is made up. Set SHOTS to a
 * folder to keep the pictures.
 */

const STAFF = "morgan.handin.e2e@example.org";
const FINANCE = "taylor.handin.e2e@example.org";

test("hand in on a phone, finance sends a trip back and pays the rest", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = await person(pool, "Morgan Handley", STAFF);
  await person(pool, "Taylor Ledger", FINANCE, true);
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
  await page.setContent(`<body style="font:20px monospace;padding:40px"><h1>CORNER HARDWARE</h1><p>made up invoice</p><p>Light bulbs ........ 18.50</p><p>Extension cord ..... 9.19</p><p>Tax ................ 2.30</p><p><b>TOTAL ............. $29.99</b></p></body>`);
  const invoice = await page.pdf({ width: "5in", height: "7in", printBackground: true });
  await receipt(pool, staff, account["5410"]!, "Maple Diner", day(7), 4188, "own", await picture(page, ["MAPLE DINER", "made up", "Lunch 38.00", "Tax 3.88", "TOTAL $41.88"]));
  const hardware = await receipt(pool, staff, null, "Corner Hardware", day(6), 2999, "church_card");
  await addFile(pool, hardware, 0, "pdf", "application/pdf", invoice);
  await addFile(pool, hardware, 1, "image", "image/heic", Buffer.from("made up, not a real picture"));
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
  await page.getByRole("button", { name: "Account for Corner Hardware: Choose an account" }).click();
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
  await checkViewer({ books, small, pocket, desk });

  // The person sees both: the trip back with its note, everything else paid back or done.
  await page.goto("/");
  await expect(card).toContainText("A trip was sent back");
  await expect(card).toContainText("Which camp was this?");
  await page.goto("/receipts/mileage");
  await expect(page.getByTestId("trip-row").filter({ hasText: "Which camp was this?" })).toHaveCount(1);
  await expect(page.getByTestId("trip-row").filter({ hasText: "Paid back" })).toHaveCount(1);
  await expect(bar).toContainText("2 to hand in");
  await shot(page, "sent-back-phone");
  await page.goto("/receipts");
  await page.getByRole("button", { name: "Paid back", exact: false }).first().click();
  await expect(page.getByTestId("receipt-row").first()).toBeVisible();

  await clear(pool);
  await pool.end();
  await context.close();
});

test("sending back the only thing in a hand-in goes to the Finance list", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const staff = await person(pool, "Morgan Handley", STAFF);
  await person(pool, "Taylor Ledger", FINANCE, true);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 7000)`, [uuidv7()]);
  const year = Number(today.slice(0, 4));
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  const account = uuidv7();
  await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, '5120', 'Office supplies')`, [account, year]);

  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, STAFF);
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const books = await desk.newPage();
  await signIn(books, FINANCE);

  const viewer = books.getByTestId("receipt-viewer");
  const cases = [
    { seed: () => receipt(pool, staff, account, "Paper Lane", day(8), 4210), from: "viewer" },
    { seed: () => receipt(pool, staff, account, "Maple Diner", day(7), 4188), from: "row" },
    { seed: () => trip(pool, staff, day(4), 620, "Lakeside Camp", "Camp visit"), from: "row" },
  ];
  for (const one of cases) {
    // What was sent back before is put out of the way, so that only one thing is handed in.
    await pool.query(`DELETE FROM receipt_hand_in_item`);
    await pool.query(`DELETE FROM receipt_hand_in`);
    await pool.query(`DELETE FROM receipt_split`);
    await pool.query(`DELETE FROM receipt`);
    await pool.query(`DELETE FROM receipt_trip`);
    await one.seed();
    await page.goto("/receipts/hand-in");
    await page.getByRole("button", { name: /^Hand in · / }).click();
    await expect(page.getByTestId("handed-in")).toBeVisible();

    await books.goto("/receipts/finance");
    await books.getByTestId("finance-row").getByRole("link", { name: /Morgan Handley/ }).first().click();
    await expect(books).toHaveURL(/\/receipts\/finance\/[0-9a-f-]{36}$/);
    if (one.from === "viewer") await books.getByTestId("finance-receipt").click({ position: { x: 4, y: 4 } });
    await (one.from === "viewer" ? viewer : books).getByRole("button", { name: /^Send back: / }).click();
    await books.getByTestId("send-back").getByLabel("What needs fixing?").fill("Which event was this for?");
    await books.getByTestId("send-back").getByRole("button", { name: "Send it back" }).click();

    await expect(books).toHaveURL(/\/receipts\/finance$/);
    await expect(books.getByTestId("saved-message")).toHaveText("Sent back");
    await expect(books.getByText("Nothing waiting")).toBeVisible();
    await expect(viewer).toHaveCount(0);
    // Back does not return to the emptied hand-in, nor to a list that still shows it.
    await books.goBack();
    await expect(books).toHaveURL(/\/receipts\/finance$/);
    await expect(books.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
    await expect(books.getByText("Nothing waiting")).toBeVisible();
    await expect(books.getByTestId("finance-row")).toHaveCount(0);
  }

  await clear(pool);
  await pool.end();
  await context.close();
  await desk.close();
});
