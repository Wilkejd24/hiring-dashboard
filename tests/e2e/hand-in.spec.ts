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
  await page.setContent(`<meta name="viewport" content="width=408"><body style="margin:0;width:360px;font:18px monospace;background:#fffdf8;padding:24px">${lines.map((l) => `<p>${l}</p>`).join("")}</body>`);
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

/** A further file on a receipt, after its first picture. */
async function addFile(pool: Pool, receiptId: string, position: number, kind: "image" | "pdf", mediaType: string, bytes: Buffer) {
  const key = `receipts/${crypto.randomUUID()}`;
  const file = path.join(E2E_FILE_STORE_DIR, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  await writeFile(`${file}.json`, JSON.stringify({ contentType: mediaType }));
  await pool.query(`INSERT INTO receipt_file (id, receipt_id, kind, original_key, media_type, size_bytes, sha256, position) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [uuidv7(), receiptId, kind, key, mediaType, bytes.length, crypto.randomUUID(), position]);
}

/** Story 21.7: pictures of the viewer, beside the story's other pictures. */
const reviewShot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await page.screenshot({ path: `${SHOTS}/built-finance-review-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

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
  // Story 21.7: everything opens over the page. Nothing in Finance opens a new tab.
  const handInUrl = books.url();
  await expect(books.locator("a[target=_blank]")).toHaveCount(0);

  // The spreadsheet and CSV stay downloads.
  for (const [name, type] of [["Spreadsheet", "spreadsheetml"], ["CSV", "text/csv"]] as const) {
    const href = await books.getByRole("link", { name, exact: true }).getAttribute("href");
    const got = await books.request.get(href!);
    expect(got.status()).toBe(200);
    expect(got.headers()["content-type"]).toContain(type);
    expect((await got.body()).length).toBeGreaterThan(100);
  }

  const asked: string[] = [];
  books.on("request", (r) => {
    if (r.resourceType() === "fetch" && r.url().includes("/receipts/finance/files/")) asked.push(new URL(r.url()).pathname);
  });
  const viewer = books.getByTestId("receipt-viewer");
  const title = viewer.locator("header h2");
  const rows = books.getByTestId("finance-receipt");
  const names = await rows.locator("button > span > span:first-child").allTextContents();
  expect([...names].sort()).toEqual(["Corner Hardware", "Maple Diner", "Paper Lane"]);
  const at = (name: string) => `${name} · ${names.indexOf(name) + 1} of 3`;

  // A short window, so that there is somewhere to be scrolled to.
  await books.setViewportSize({ width: 1280, height: 420 });
  await books.mouse.wheel(0, 250);
  await expect.poll(() => books.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const pressed = rows.nth(1).locator("button").first();
  await pressed.scrollIntoViewIfNeeded();
  const scrolled = await books.evaluate(() => window.scrollY);

  // Close, Escape and the back gesture each leave the page where it was, with focus on what was pressed.
  for (const leave of [
    () => viewer.getByRole("button", { name: "Close" }).click(),
    () => books.keyboard.press("Escape"),
    () => books.goBack(),
  ]) {
    // Pressed by the row's edge, not on its words.
    await pressed.press("Enter");
    await expect(title).toHaveText(`${names[1]} · 2 of 3`);
    await leave();
    await expect(viewer).toHaveCount(0);
    await expect(books).toHaveURL(handInUrl);
    await expect(pressed).toBeFocused();
    expect(await books.evaluate(() => window.scrollY)).toBe(scrolled);
  }
  await books.setViewportSize({ width: 1280, height: 900 });

  // Previous and Next, by button and arrow keys; the ends do not wrap.
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await expect(viewer.getByRole("button", { name: "Previous receipt" })).toHaveAttribute("aria-disabled", "true");
  await viewer.getByRole("button", { name: "Next receipt" }).click();
  await expect(title).toHaveText(`${names[1]} · 2 of 3`);
  await books.keyboard.press("ArrowRight");
  await books.keyboard.press("ArrowRight");
  await expect(title).toHaveText(`${names[2]} · 3 of 3`);
  await expect(viewer.getByRole("button", { name: "Next receipt" })).toHaveAttribute("aria-disabled", "true");
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[1]} · 2 of 3`);
  await books.keyboard.press("Escape");

  // A photo beside what was entered, and zoomed.
  asked.length = 0;
  await books.getByRole("button", { name: "Paper Lane, picture 1" }).click();
  await expect(title).toHaveText(at("Paper Lane"));
  const photo = viewer.getByRole("img", { name: "Paper Lane, picture 1" });
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  const details = viewer.getByTestId("viewer-details");
  for (const text of ["Paper Lane", "$42.10", "5120 Office supplies", "Church card"]) await expect(details).toContainText(text);
  await a11y(books);
  await reviewShot(books, "photo-laptop");
  await viewer.getByRole("button", { name: "Zoom in: Paper Lane, picture 1" }).click();
  const zoomed = books.getByRole("dialog", { name: "Receipt, zoomed" });
  await expect(zoomed).toBeVisible();
  // Escape closes the zoom only.
  await books.keyboard.press("Escape");
  await expect(zoomed).toBeHidden();
  await expect(viewer).toBeVisible();
  // Closing asks for no file again.
  await books.waitForLoadState("networkidle");
  const askedAgain: string[] = [];
  const noteFile = (r: { url(): string }) => void (new URL(r.url()).pathname.startsWith("/receipts/files/") && askedAgain.push(r.url()));
  books.on("request", noteFile);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await books.waitForTimeout(400);
  expect(askedAgain).toEqual([]);
  books.off("request", noteFile);

  // A receipt with several files shows them all in order: the PDF drawn on the page, the HEIC offered to download.
  await books.getByRole("button", { name: "Corner Hardware, PDF 1" }).click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible();
  await expect(viewer.getByText("This file can’t be shown here.")).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Download it" })).toHaveAttribute("download", "");
  const drawn = (await viewer.getByRole("img", { name: "PDF page 1" }).boundingBox())!;
  expect((await viewer.getByRole("link", { name: "Download it" }).boundingBox())!.y).toBeGreaterThan(drawn.y);
  await a11y(books);
  await reviewShot(books, "pdf-laptop");
  await books.keyboard.press("Escape");

  // Only what is shown and the next receipt are asked for.
  asked.length = 0;
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await books.waitForLoadState("networkidle");
  // One file each that can be shown (the HEIC is never asked for), so two and not the third receipt's.
  expect(asked.length).toBe(2);
  await books.keyboard.press("Escape");

  // Open PDF, on the hand-in: the same viewer, with Download beside it.
  const openPdf = books.getByRole("button", { name: "Open PDF", exact: true });
  await openPdf.click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible({ timeout: 30_000 });
  const download = viewer.getByRole("link", { name: "Download", exact: true });
  const got = await books.request.get((await download.getAttribute("href"))!);
  expect(got.headers()["content-type"]).toContain("application/pdf");
  const [saved] = await Promise.all([books.waitForEvent("download"), download.click()]);
  expect(saved.suggestedFilename()).toMatch(/\.pdf$/);
  await books.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(books).toHaveURL(handInUrl);
  await expect(openPdf).toBeFocused();
  // And on the list.
  await books.goto("/receipts/finance");
  await books.getByRole("button", { name: "Open PDF: Morgan Handley" }).click();
  await expect(viewer.getByRole("img", { name: "PDF page 1" })).toBeVisible({ timeout: 30_000 });
  await books.keyboard.press("Escape");
  await expect(books).toHaveURL(/\/receipts\/finance$/);

  // On a phone the picture comes first and the details sit under it.
  await small.goto(handInUrl);
  await small.getByRole("button", { name: "Paper Lane, picture 1" }).click();
  const onPhone = small.getByTestId("receipt-viewer");
  const smallPhoto = onPhone.getByRole("img", { name: "Paper Lane, picture 1" });
  await expect.poll(() => smallPhoto.evaluate((i: HTMLImageElement) => i.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  expect((await onPhone.getByTestId("viewer-details").boundingBox())!.y).toBeGreaterThan((await smallPhoto.boundingBox())!.y);
  expect(await noHorizontalScroll(small)).toBe(true);
  await a11y(small);
  await reviewShot(small, "photo-phone");
  await onPhone.getByRole("button", { name: /^Send back/ }).click();
  await small.getByTestId("send-back").getByLabel("What needs fixing?").fill("Which room were the pens for?");
  await reviewShot(small, "send-back-phone");
  await small.getByTestId("send-back").getByRole("button", { name: "Cancel" }).click();
  await expect(onPhone).toBeVisible();
  await small.goBack();
  await expect(onPhone).toHaveCount(0);
  await expect(small).toHaveURL(handInUrl);
  await small.getByRole("button", { name: "Corner Hardware, PDF 1" }).click();
  await expect(onPhone.getByRole("img", { name: "PDF page 1" })).toBeVisible();
  await reviewShot(small, "pdf-phone");
  // No new tab was opened (one would still be open).
  expect(pocket.pages()).toEqual([small]);
  await pocket.close();

  // Send back from the viewer, which goes on to the next receipt.
  await books.goto(handInUrl);
  await rows.nth(0).click({ position: { x: 4, y: 4 } });
  await viewer.getByRole("button", { name: `Send back: ${names[0]}` }).click();
  const note = books.getByTestId("send-back");
  await note.getByLabel("What needs fixing?").fill("Which event was this for?");
  // The arrow keys belong to the note while writing it.
  await books.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(`${names[0]} · 1 of 3`);
  await reviewShot(books, "send-back-laptop");
  await note.getByRole("button", { name: "Send it back" }).click();
  await expect(title).toHaveText(`${names[1]} · 1 of 2`);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await expect(books).toHaveURL(handInUrl);
  await expect(rows).toHaveCount(2);
  await expect(books.locator("#receipts-heading")).toBeFocused();
  expect(desk.pages()).toEqual([books]);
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
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone')`);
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
