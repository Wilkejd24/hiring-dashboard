import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.11: with nobody holding finance access, handing in works as the old app did, on a phone and a laptop. Every
 * person, shop, place and address is made up, and emails go to a file. Set SHOTS to a folder to keep the pictures.
 */

const SHOTS = process.env.SHOTS;
const OFFICE = "office@example.org";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const LAPTOP = { viewport: { width: 1280, height: 860 } };
const SIZES = [["phone", PHONE, "robin.asbefore.e2e@example.org"], ["laptop", LAPTOP, "quinn.asbefore.e2e@example.org"]] as const;

type Mail = { idempotencyKey?: string; to: string | string[]; cc?: string[]; subject: string; text: string; attachments?: { filename: string; content: string }[] };
const mails = async () => (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Mail);
const reports = async (subject: RegExp) => (await mails()).filter((m) => subject.test(m.subject));

/** Each person signs in once: many links in a minute are refused. */
const sessions = new Map<string, Awaited<ReturnType<BrowserContext["cookies"]>>>();
async function signIn(page: Page, email: string) {
  const kept = sessions.get(email);
  if (kept) return page.context().addCookies(kept);
  const sent = async () => (await mails()).filter((m) => m.to === email);
  const before = (await sent()).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await sent()).length).toBeGreaterThan(before);
  await page.goto((await sent()).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0]);
  await expect(page).toHaveURL(/\/(roles)?$/);
  sessions.set(email, await page.context().cookies());
}

const open = async (browser: Browser, size: typeof PHONE | typeof LAPTOP) => (await browser.newContext({ ...size, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
async function shot(page: Page, name: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/built-as-before-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const year = Number(today.slice(0, 4));
const TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt_split", "receipt_file", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_person", "receipt_settings"];

let pool: Pool;
let held: string[] = [];
let account = "";
const clear = async () => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};

test.beforeAll(async () => {
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  held = (await pool.query(`UPDATE "user" SET finance_access = false WHERE finance_access RETURNING id`)).rows.map((r) => r.id as string);
});
test.beforeEach(async () => {
  await clear();
  account = uuidv7();
  await pool.query(`INSERT INTO receipt_settings (id) VALUES (1)`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 7000)`, [uuidv7()]);
  await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
  await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, '5120', 'Office supplies')`, [account, year]);
});
test.afterAll(async () => {
  await clear();
  await pool.query(`UPDATE "user" SET active = false WHERE email LIKE '%.asbefore.e2e@example.org'`);
  await pool.query(`UPDATE "user" SET finance_access = true WHERE id = ANY($1)`, [held]);
  await pool.end();
});

async function person(email: string) {
  const name = `${email[0]!.toUpperCase()}${email.split(".")[0]!.slice(1)} Sample`;
  return (
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, receipts_level) VALUES ($1, $2, $3, true, 'staff', true, 'own') ON CONFLICT (email) DO UPDATE SET active = true RETURNING id`, [uuidv7(), name, email])
  ).rows[0].id as string;
}
async function addReceipt(owner: string, vendor: string, cents: number, paidBy: "own" | "church_card", withAccount = true) {
  const id = uuidv7();
  await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, state, draft) VALUES ($1, $2, $3, $4, $5, $6, 'to_hand_in', false)`, [id, owner, today, cents, vendor, paidBy]);
  if (withAccount) await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, $4)`, [uuidv7(), id, account, cents]);
}
const addTrip = (owner: string, to: string, purpose: string, miles: number) =>
  pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, $3, $4, true, $5, 'Church', $6)`, [uuidv7(), owner, today, miles, purpose, to]);
const count = async (table: "receipt" | "receipt_trip", owner: string, state: string) => Number((await pool.query(`SELECT count(*) FROM ${table} WHERE owner_id = $1 AND state = $2`, [owner, state])).rows[0].count);

/** Three with an account (184.20) and one without (12.50). */
async function four(owner: string) {
  await addReceipt(owner, "Paper Lantern Supply", 4210, "church_card");
  await addReceipt(owner, "Corner Hardware", 10021, "church_card");
  await addReceipt(owner, "Maple Diner", 4189, "own");
  await addReceipt(owner, "Hillside Books", 1250, "own", false);
}

for (const [size, options, email] of SIZES) {
  test(`receipts on a ${size}: Create PDF, Email it, Undo, and where reports go`, async ({ browser }) => {
    test.setTimeout(150_000);
    const owner = await person(email);
    await four(owner);
    await addTrip(owner, "Lakeside Camp", "Camp visit", 620);
    const page = await open(browser, options);
    await signIn(page, email);

    // The bar counts receipts only. With no address set, a link takes the place of Email it.
    await page.goto("/receipts");
    await expect(page.locator("[data-hand-in-bar]")).toContainText("4 to hand in · $196.70");
    await page.locator("[data-hand-in-bar]").getByRole("link", { name: "Hand in" }).click();
    const actions = page.getByTestId("hand-in-actions");
    await expect(page.getByTestId("hand-in-total")).toHaveText("3 receipts · $184.20");
    await expect(actions).toContainText("Church card $142.31 · Pay me back $41.89");
    await expect(actions).toContainText("You can undo this.");
    await expect(page.getByText("Camp visit")).toHaveCount(0);
    await expect(actions.getByRole("button", { name: "Email it" })).toHaveCount(0);
    await shot(page, `no-address-${size}`);

    // One's own address, from that link.
    await actions.getByRole("link", { name: "Set where to email it" }).click();
    await page.getByLabel("Email addresses").fill("office");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("“office” doesn’t look like an email address.")).toBeVisible();
    await page.getByLabel("Email addresses").fill(`${OFFICE}, second@example.org`);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await shot(page, `send-to-${size}`);
    // Cleared again, the church's is used.
    await pool.query(`UPDATE receipt_settings SET report_emails = $1`, [[OFFICE]]);
    await page.getByLabel("Email addresses").fill("");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`Yours go to the church’s address, ${OFFICE}.`)).toBeVisible();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(actions).toContainText(`Sends to ${OFFICE}, with a copy to you.`);
    await shot(page, `hand-in-${size}`);

    // Create PDF: a tab of its own with the PDF of the hand-in, and this page stays.
    const exported = page.context().waitForEvent("request", (r) => r.url().includes("/receipts/export?"));
    const tab = page.waitForEvent("popup");
    await actions.getByRole("button", { name: "Create PDF" }).click();
    await tab;
    expect((await exported).url()).toMatch(/kind=pdf&handIn=[0-9a-f-]{36}$/);
    const done = page.getByTestId("handed-in");
    await expect(done).toContainText("Handed in 3 receipts.");
    await expect(page).toHaveURL(/\/receipts\/hand-in$/);
    expect(await count("receipt", owner, "handed_in")).toBe(3);
    await expect(done.getByRole("link", { name: "Get the PDF" })).toBeVisible();
    await done.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Undone: 3 back to not handed in.")).toBeVisible();
    expect(await count("receipt", owner, "handed_in")).toBe(0);

    // With no account it can be ticked all the same. Email it, pressed twice, goes once.
    await page.getByRole("checkbox", { name: /Hillside Books/ }).check();
    await expect(page.getByText("Ticked without an account: its page will say “No account”.")).toBeVisible();
    await expect(page.getByTestId("hand-in-total")).toHaveText("4 receipts · $196.70");
    const name = `${email[0]!.toUpperCase()}${email.split(".")[0]!.slice(1)} Sample`;
    await actions.getByRole("button", { name: "Email it" }).dblclick();
    await expect(done).toContainText(`Emailed 4 receipts to ${OFFICE}. You were copied. They’re now handed in.`);
    const mine = await reports(new RegExp(`^Expense report from ${name}: 4 expenses, \\$196\\.70$`));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ to: [OFFICE], cc: [email] });
    expect(Buffer.from(mine[0]!.attachments![0]!.content, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    await shot(page, `emailed-${size}`);
    await page.reload();
    await expect(page.getByTestId("waiting-hand-in")).toContainText("4 receipts");
    await page.getByTestId("waiting-hand-in").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Undone: 4 back to not handed in. The email has already gone.")).toBeVisible();

    // "Mark them handed in" off: the PDF opens and nothing changes.
    await page.getByText("More options").click();
    await page.getByLabel("Mark them handed in").uncheck();
    const plain = page.context().waitForEvent("request", (r) => r.url().includes("/receipts/export?"));
    await actions.getByRole("button", { name: "Create PDF" }).click();
    expect((await plain).url()).toMatch(/receipts=/);
    expect(await count("receipt", owner, "handed_in")).toBe(0);
    await page.context().close();
  });

  test(`mileage on a ${size}: Make report`, async ({ browser }) => {
    test.setTimeout(120_000);
    const owner = await person(email);
    await addTrip(owner, "Lakeside Camp", "Camp visit", 620);
    await addTrip(owner, "Maple Street Hospital", "Hospital visit", 1070);
    await pool.query(`UPDATE receipt_settings SET report_emails = $1`, [[OFFICE]]);
    const page = await open(browser, options);
    await signIn(page, email);
    await page.goto("/");
    await page.getByRole("link", { name: "Make a mileage report" }).click();
    const sheet = page.getByTestId("make-report");
    await expect(sheet).toContainText("$23.66");
    await expect(sheet).toContainText("2 trips will be marked handed in. You can undo this.");
    await shot(page, `make-report-${size}`);
    await sheet.getByRole("button", { name: "Close" }).click();
    // The bar leaves the end of the page free.
    await page.getByRole("link", { name: "My places" }).click({ trial: true, timeout: 5000 });

    // The spreadsheets mark nothing; the bar opens the same sheet.
    await page.locator("[data-hand-in-bar]").getByRole("button", { name: "Make report" }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("link", { name: "Excel" }).click()]);
    expect(file.suggestedFilename()).toMatch(/^mileage-report-.*\.xlsx$/);
    expect(await count("receipt_trip", owner, "handed_in")).toBe(0);

    const report = page.context().waitForEvent("request", (r) => r.url().includes("/receipts/mileage/report?kind=pdf"));
    await sheet.getByRole("button", { name: "PDF" }).click();
    expect((await report).url()).toMatch(/made=[0-9a-f-]{36}$/);
    await expect(page.getByTestId("handed-in")).toContainText("Handed in 2 trips.");
    await expect(page.locator("[data-hand-in-bar]")).toHaveCount(0);
    expect(await count("receipt_trip", owner, "handed_in")).toBe(2);
    await page.getByTestId("handed-in").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Undone: 2 back to not handed in.")).toBeVisible();

    await page.getByTestId("mileage-total").getByRole("button", { name: "Make report" }).click();
    await sheet.getByRole("button", { name: "Email it" }).click();
    await expect(page.getByTestId("handed-in")).toContainText(`Emailed 2 trips to ${OFFICE}. You were copied. They’re now handed in.`);
    // A trip handed in leads to where it is undone.
    const handedIn = (await pool.query(`SELECT id FROM receipt_trip WHERE owner_id = $1 LIMIT 1`, [owner])).rows[0].id as string;
    await page.goto(`/receipts/mileage/${handedIn}`);
    await page.getByRole("link", { name: "Undo or get the PDF" }).click();
    await page.getByTestId("waiting-hand-in").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("The email has already gone.")).toBeVisible();
    await page.context().close();
  });
}

test("from the home screen a PDF opens over the page, and closing it comes back", async ({ browser }) => {
  const owner = await person(SIZES[0][2]);
  await four(owner);
  const page = await open(browser, PHONE);
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  let tabs = 0;
  page.on("popup", () => void tabs++);
  await signIn(page, SIZES[0][2]);
  await page.goto("/receipts/hand-in");
  await page.getByRole("button", { name: "Create PDF" }).click();
  const viewer = page.getByRole("dialog", { name: /3 receipts/ });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByAltText("PDF page 1")).toBeVisible();
  await viewer.getByRole("button", { name: /Close/ }).click();
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId("handed-in")).toContainText("Handed in 3 receipts.");
  await expect(page).toHaveURL(/\/receipts\/hand-in$/);
  expect(tabs).toBe(0);
  // The same from "Get the PDF", closed with the back gesture.
  await page.getByTestId("handed-in").getByRole("link", { name: "Get the PDF" }).click();
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId("handed-in")).toContainText("Handed in 3 receipts.");
  await page.context().close();
});

test("a save that fails closes the tab, says so and marks nothing", async ({ browser }) => {
  const owner = await person(SIZES[1][2]);
  await four(owner);
  const page = await open(browser, LAPTOP);
  await signIn(page, SIZES[1][2]);
  await page.goto("/receipts/hand-in");
  await page.route("**/receipts/hand-in", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Create PDF" }).click();
  const tab = await popup;
  if (!tab.isClosed()) await tab.waitForEvent("close");
  await expect(page.getByText("Couldn’t save. Check your connection and try again.")).toBeVisible();
  expect(await count("receipt", owner, "handed_in")).toBe(0);

  // An email with no answer keeps its key, also when something else was pressed in between, so it can't be sent twice.
  await pool.query(`UPDATE receipt_settings SET report_emails = $1`, [[OFFICE]]);
  await page.reload();
  const email = page.getByRole("button", { name: "Email it" });
  const keys = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("receipts.email-press") ?? "{}") as Record<string, { key: string }>).map((h) => h.key));
  await email.click();
  await expect(page.getByText(/No answer came back/)).toBeVisible();
  const [first] = await keys();
  await page.getByRole("checkbox", { name: /Maple Diner/ }).uncheck();
  await email.click();
  await expect.poll(async () => (await keys()).length).toBe(2);
  await expect(email).toBeEnabled();
  await page.unroute("**/receipts/hand-in");
  await page.reload();
  await email.click();
  await expect(page.getByTestId("handed-in")).toContainText("Emailed 3 receipts");
  const [mail] = (await reports(/^Expense report from Quinn Sample: 3 expenses/)).slice(-1);
  expect(mail!.idempotencyKey).toContain(first!);
  expect(await keys()).not.toContain(first);
  await page.context().close();
});

test("the admin sets the church's address once, and practice shows the same buttons", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await open(browser, LAPTOP);
  const admin = await person("avery.asbefore.e2e@example.org");
  await pool.query(`UPDATE "user" SET app_role = 'admin' WHERE id = $1`, [admin]);
  await signIn(page, "avery.asbefore.e2e@example.org");
  await page.goto("/settings/receipts/reports");
  await page.getByLabel("Email addresses").fill(OFFICE);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await shot(page, "setting-laptop");
  await page.setViewportSize(PHONE.viewport);
  await shot(page, "setting-phone");
  expect((await pool.query(`SELECT report_emails FROM receipt_settings`)).rows[0].report_emails).toEqual([OFFICE]);

  const before = (await reports(/report from/)).length;
  await page.goto("/receipts/practice/hand-in");
  await expect(page.getByTestId("practice-instruction")).toContainText("Create PDF");
  await expect(page.getByRole("button", { name: "Email it" })).toBeVisible();
  await page.getByRole("button", { name: "Create PDF" }).click();
  await expect(page.getByTestId("practice-done")).toContainText("That’s handing in");
  expect((await reports(/report from/)).length).toBe(before);
  expect(page.context().pages()).toHaveLength(1);
  await page.context().close();
});
