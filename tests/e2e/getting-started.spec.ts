import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 19.10: a made-up person goes through every step of "Getting started" on a phone and on a laptop. What practice
 * must never do is counted: no receipt, trip, hand-in or file, and no request to an address that uploads, reads, looks
 * up or exports; the only server action is the one that notes the step. Set SHOTS to a folder to keep the pictures.
 */

const SHOTS = process.env.SHOTS;
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };

async function emailsTo(address: string): Promise<string[]> {
  const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address)
    .map((m) => m.text);
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  // Link opens are rate-limited across the run.
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/$/);
}

const REAL = ["receipt", "receipt_file", "receipt_split", "receipt_account_choice", "receipt_trip", "receipt_usual_trip", "receipt_hand_in", "receipt_hand_in_item"];
const counts = async (pool: Pool) => Object.fromEntries(await Promise.all(REAL.map(async (t) => [t, (await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n])));

/** In light and in dark (story 19.11), as the device asks for. */
const check = async (page: Page, name: string) => {
  // The title of the next page can arrive just after its content.
  await expect(page).toHaveTitle(/\S/);
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
    const dark = colorScheme === "dark" ? "-dark" : "";
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/built-${name}${dark}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    await expectNoSeriousA11yIssues(page);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} scrolls sideways`).toBe(true);
};

const ringed = (page: Page, guide: string) =>
  page.locator(`[data-guide="${guide}"]`).filter({ visible: true }).evaluate((el) => getComputedStyle(el).boxShadow.includes("6px"));

let pool: Pool;
let openTo: string | undefined;
const EMAILS = ["riley.start.e2e@example.org", "casey.start.e2e@example.org"];

test.beforeAll(async () => {
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  openTo = (await pool.query(`SELECT open_to FROM receipt_settings WHERE id = 1`)).rows[0]?.open_to;
  await pool.query(`INSERT INTO receipt_settings (id, open_to) VALUES (1, 'everyone') ON CONFLICT (id) DO UPDATE SET open_to = 'everyone'`);
  for (const [i, email] of EMAILS.entries()) {
    const made = await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access) VALUES ($1, $2, $3, true, 'staff', true, $4) ON CONFLICT (email) DO UPDATE SET active = true, finance_access = $4 RETURNING id`,
      [uuidv7(), i ? "Casey Lane" : "Riley Harper", email, i === 1],
    );
    await pool.query(`DELETE FROM getting_started WHERE user_id = $1`, [made.rows[0].id]);
  }
});

test.afterAll(async () => {
  if (openTo) await pool.query(`UPDATE receipt_settings SET open_to = $1 WHERE id = 1`, [openTo]);
  else await pool.query(`DELETE FROM receipt_settings WHERE id = 1`);
  await pool.end();
});

/** Every request made from a practice page that is not a page, a script, or the note that the step was done. */
function watchPractice(page: Page) {
  const wrong: string[] = [];
  let notes = 0;
  page.on("request", (r) => {
    const from = new URL(page.url()).pathname;
    if (!from.startsWith("/receipts/practice/")) return;
    const { pathname: path, origin, protocol } = new URL(r.url());
    if (protocol.startsWith("http") && origin !== new URL(page.url()).origin) wrong.push(`${r.method()} ${origin}`);
    else if (/^\/receipts\/(upload|read|export|files|mileage\/lookup|finance\/(files|export))/.test(path)) wrong.push(`${r.method()} ${path}`);
    else if (r.method() !== "GET") {
      if (r.headers()["next-action"] && path === from) notes++;
      else wrong.push(`${r.method()} ${path}`);
    }
  });
  return { wrong, notes: () => notes };
}

for (const [device, viewport, email] of [["phone", PHONE, EMAILS[0]!], ["laptop", LAPTOP, EMAILS[1]!]] as const) {
  test(`every step on a ${device}, and nothing of it is real`, async ({ page }) => {
    test.setTimeout(200_000);
    page.setDefaultTimeout(8_000);
    const phone = device === "phone";
    await page.setViewportSize(viewport);
    const before = await counts(pool);
    const seen = watchPractice(page);
    // Practice never asks the device where it is.
    let located = 0;
    await page.exposeFunction("noteLocated", () => void located++);
    await page.addInitScript(() => {
      const note = (_: unknown, fail?: (e: unknown) => void) => {
        (window as unknown as { noteLocated: () => void }).noteLocated();
        fail?.({ code: 1 });
        return 0;
      };
      Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition: note, watchPosition: note, clearWatch: () => {} } });
    });
    await signIn(page, email);

    const card = page.getByTestId("getting-started");
    await expect(card).toContainText("4 short steps");
    await check(page, `${device}-home`);
    const menuNumbers = async () => (await page.request.get("/api/menu-counts")).json();
    const numbers = await menuNumbers();

    // The phone step, marked by the person.
    await card.getByRole("link", { name: "Start: Put the portal on your phone" }).click();
    await expect(page.getByTestId("phone-steps")).toContainText("Tap Share");
    await expect(page.getByTestId("phone-steps")).toContainText("Leave “Open as Web App” on");
    await expect(page.getByTestId("older-icon")).toContainText("delete the bookmark");
    await expect(page.getByTestId("phone-icon")).toContainText("CCC Staff");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/staff-app/manifest.webmanifest");
    await expect(page.getByTestId("phone-steps").getByRole("link")).toHaveAttribute("href", /^http:\/\/localhost:\d+\/$/);
    await check(page, `${device}-put-on-phone`);
    await page.getByRole("button", { name: "Android" }).click();
    await expect(page.getByTestId("phone-steps")).toContainText("Tap the three dots");
    await expect(page.getByTestId("phone-steps")).toContainText("Tap Install");
    await expect(page.getByTestId("older-icon")).toContainText("remove it from your home screen");
    await page.getByRole("button", { name: "It’s on my phone" }).click();
    await expect(card).toContainText("1 of 4 done");

    // The first time Receipts is opened.
    await page.goto("/receipts");
    const offer = page.getByTestId("module-offer");
    await expect(offer).toContainText("New to Receipts?");
    await check(page, `${device}-offer`);
    await offer.getByRole("button", { name: "Show me" }).click();

    // A receipt.
    const says = page.getByTestId("practice-instruction");
    await expect(says).toHaveText(phone ? /Tap the \+/ : /Press Add a receipt/, { useInnerText: true });
    await expect(says).toBeFocused();
    expect(await ringed(page, phone ? "quick-add" : "add")).toBe(true);
    await check(page, `${device}-receipt-1`);
    await page.getByRole("button", { name: phone ? "Add a receipt or trip" : "Add a receipt", exact: true }).click();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await check(page, `${device}-receipt-add`);
    await page.getByRole("button", { name: /Take a photo of a receipt/ }).click();
    await expect(says).toContainText("Choose an account");
    await expect(says).toBeFocused();
    const account = page.getByTestId("account-button");
    await expect(account).toBeInViewport({ ratio: 1 });
    expect(await ringed(page, "account")).toBe(true);
    expect(await ringed(page, "save")).toBe(false);
    await check(page, `${device}-receipt-2`);
    await account.click();
    await page.getByTestId("account-dialog").getByRole("button", { name: /5410 Hospitality/ }).click();
    expect(await ringed(page, "save")).toBe(true);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const end = page.getByTestId("practice-done");
    await expect(end).toContainText("That’s a receipt");
    await expect(page.getByTestId("receipt-row")).toContainText("5410 Hospitality");
    await check(page, `${device}-receipt-3`);

    // A trip.
    await end.getByRole("link", { name: "Next: log a trip" }).click();
    await expect(says).toContainText("Log a trip");
    expect(await ringed(page, phone ? "quick-add" : "log-trip")).toBe(true);
    if (phone) {
      await page.getByRole("button", { name: "Add a receipt or trip" }).click();
      await page.getByTestId("quick-add-dialog").getByRole("button", { name: /Log a trip/ }).click();
    } else await page.getByRole("button", { name: "Log a trip" }).click();
    await expect(page.getByTestId("trip-amount")).toContainText("$8.68");
    await check(page, `${device}-trip`);
    // Changing a place finds only made-up ones, and "Here" doesn't ask the phone.
    await page.getByRole("button", { name: "Change To" }).click();
    await page.getByRole("button", { name: "Here" }).click();
    await expect(page.getByText("Practice doesn’t ask where you are")).toBeVisible();
    await expect(page.getByText("Current location")).toHaveCount(0);
    await page.getByLabel("To", { exact: true }).fill("hill");
    await page.getByRole("button", { name: "Hillside Park" }).click();
    await page.getByRole("button", { name: /^Save trip/ }).click();
    await expect(end).toContainText("That’s a trip");

    // Stop, and carry on from Home.
    await end.getByRole("link", { name: "Stop here" }).click();
    await expect(card).toContainText("3 of 4 done");
    await card.getByRole("link", { name: "Start: Hand them in" }).click();
    await expect(says).toContainText("Everything is ticked");
    await check(page, `${device}-hand-in`);
    await page.getByRole("button", { name: "Hand in · 2 items · $50.56" }).click();
    await expect(end).toContainText("That’s handing in");
    await check(page, `${device}-hand-in-done`);
    await end.getByRole("link", { name: "Finish" }).click();

    await expect(card).toContainText("You’re all set");
    await check(page, `${device}-all-set`);
    await card.getByRole("button", { name: "OK" }).click();
    await expect(card).toHaveCount(0);

    // Always there again, under one's name.
    await page.getByTestId("header-menu-button").click();
    await page.getByRole("link", { name: "Getting started" }).click();
    await expect(page.getByTestId("step-group")).toHaveCount(2);
    await expect(page.getByTestId("step-group").last()).toContainText("3 of 3");
    await check(page, `${device}-all-steps`);

    // None of it is real.
    expect(seen.wrong).toEqual([]);
    expect(located).toBe(0);
    expect(seen.notes()).toBe(3);
    expect(await counts(pool)).toEqual(before);
    expect(await menuNumbers()).toEqual(numbers);
    for (const path of ["/receipts", "/receipts/hand-in", "/receipts/spending", ...(phone ? [] : ["/receipts/finance"])]) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Maple Diner|Lakeside Camp/);
    }
    await expect(page.getByTestId("module-offer")).toHaveCount(0);

    // Story 19.19: once more from the first step, the offer of Receipts too.
    await page.goto("/getting-started");
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(card).toContainText("4 short steps");
    await expect(card.getByRole("link", { name: "Start: Put the portal on your phone" })).toBeVisible();
    await page.goto("/getting-started");
    await expect(page.getByTestId("step-group")).toHaveCount(2);
    await expect(page.getByTestId("start-over")).toHaveCount(0);
    await page.goto("/receipts");
    await expect(page.getByTestId("module-offer")).toBeVisible();
    expect(await counts(pool)).toEqual(before);
  });
}

test("hiding the card, stopping, and working by keyboard", async ({ page }) => {
  test.setTimeout(120_000);
  await pool.query(`DELETE FROM getting_started WHERE user_id IN (SELECT id FROM "user" WHERE email = $1)`, [EMAILS[0]]);
  await page.setViewportSize(LAPTOP);
  await signIn(page, EMAILS[0]!);
  await page.goto("/receipts/practice/receipt");
  await page.getByRole("button", { name: "Add a receipt", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /Take a photo of a receipt/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("practice-instruction")).toBeFocused();
  await page.getByRole("link", { name: "Stop practice" }).press("Enter");
  // Stopped halfway: not done, and the card still offers the first step.
  await expect(page.getByTestId("getting-started")).toContainText("4 short steps");
  await page.getByRole("button", { name: "Hide Getting started" }).press("Enter");
  await expect(page.getByTestId("getting-started")).toHaveCount(0);
  await page.goto("/receipts");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByTestId("module-offer")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("module-offer")).toHaveCount(0);
  // Hidden is not for good either.
  await page.goto("/getting-started");
  await page.getByRole("button", { name: "Start over" }).press("Enter");
  await expect(page.getByTestId("getting-started")).toContainText("4 short steps");
});
