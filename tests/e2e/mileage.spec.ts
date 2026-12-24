import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.3: on a phone, a made-up person logs a round trip and adds it again as a usual trip. Place search is the
 * fake of src/platform/places.ts. Set SHOTS to a folder to keep the pictures.
 */

const EMAIL = "robin.miles.e2e@example.org";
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
  // A button just pressed is still fading to its new colors; the check reads it once it has arrived.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// The viewport, not the whole page, so the tab bar sits where it does on a phone.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-mileage-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const TABLES = ["receipt_usual_trip", "receipt_trip", "receipt_person", "receipt_mileage_rate", "receipt_settings"];
const clear = async (pool: Pool) => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};

test("a person logs a round trip and adds it again as a usual trip", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, receipts_level) VALUES ($1, 'Robin Miles', $2, true, 'staff', true, 'own') ON CONFLICT (email) DO NOTHING`, [uuidv7(), EMAIL]);
  await pool.query(`INSERT INTO receipt_settings (id, church_label, church_lat, church_lon) VALUES (1, '1 Chapel Lane, Springfield, IL', 39.7, -89.7)`);
  await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, '2020-01-01', 5000)`, [uuidv7()]);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, EMAIL);

  await page.goto("/receipts/mileage");
  await expect(page.getByRole("heading", { name: "Mileage", level: 1 })).toBeVisible();
  await expect(page.getByText("Log your first trip")).toBeVisible();
  await page.getByRole("link", { name: "Log a trip" }).click();

  await page.getByRole("group", { name: "Shortcuts for From" }).getByRole("button", { name: "Church" }).click();
  await page.getByLabel("To", { exact: true }).fill("maple");
  await page.getByTestId("place-results").getByRole("button", { name: /Maple Diner/ }).click();
  await expect(page.getByLabel("Miles, one way")).toHaveValue("12.4");
  await page.getByRole("button", { name: "Round trip" }).click();
  await expect(page.getByTestId("trip-amount")).toContainText("12.4 miles each way, 24.8 in all");
  await expect(page.getByTestId("trip-amount")).toContainText("$12.40");
  await page.getByLabel("What was it for?").fill("Youth lunch");
  await page.getByLabel("Save as a usual trip").check();
  await page.getByLabel("Name for this usual trip").fill("Lunch run");
  expect(await noHorizontalScroll(page)).toBe(true);
  await a11y(page);
  await page.getByRole("button", { name: "Round trip" }).scrollIntoViewIfNeeded();
  await shot(page, "log-phone");
  await page.getByRole("button", { name: "Save trip" }).click();

  await expect(page.getByTestId("trip-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Add Lunch run for today" }).click();
  await expect(page.getByTestId("trip-row")).toHaveCount(2);
  await expect(page.getByTestId("period-total")).toHaveText("$24.80");
  await expect(page.getByTestId("mileage-total")).toContainText("49.6 miles · 2 trips");

  // Change one, then delete it, asked first.
  await page.getByTestId("trip-row").first().click();
  await expect(page.getByRole("heading", { name: "Edit trip" })).toBeVisible();
  await a11y(page);
  await shot(page, "edit-phone");
  await page.getByLabel("Miles, one way").fill("10");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("mileage-total")).toContainText("44.8 miles · 2 trips");
  await expect(page.getByTestId("period-total")).toHaveText("$22.40");
  await page.getByTestId("trip-row").first().click();
  await page.getByRole("button", { name: "Delete trip" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByTestId("trip-row")).toHaveCount(1);

  // Inside Receipts the tab bar has Mileage.
  const tabs = page.getByRole("navigation", { name: "Sections" });
  await expect(tabs.getByRole("link", { name: "Mileage" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Receipts" })).not.toHaveAttribute("aria-current", "page");

  // My places: a home, then a trip from it that keeps only the word.
  await page.getByRole("link", { name: "My places" }).click();
  await page.getByLabel("Home address", { exact: true }).fill("library");
  await page.getByTestId("place-results").getByRole("button", { name: /Riverside Library/ }).click();
  await expect(page.getByRole("button", { name: "Remove home" })).toBeVisible();
  await a11y(page);
  await shot(page, "places-phone");

  // A few more trips, for the pictures of the list.
  const owner = (await pool.query(`SELECT id FROM "user" WHERE email = $1`, [EMAIL])).rows[0].id;
  for (const [day, miles, purpose, to] of [["2026-11-19", 860, "Hospital visit", "Riverside Library, 22 Pine Street, Springfield, IL"], ["2026-11-04", 1530, "Supplies", "Maple Diner, 10 Oak Avenue, Springfield, IL"]] as const) {
    await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, $3, $4, true, $5, 'Church', $6)`, [uuidv7(), owner, day, miles, purpose, to]);
  }
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, storageState: await context.storageState() });
  const wide = await desktop.newPage();
  for (const [view, name] of [[page, "phone"], [wide, "desktop"]] as const) {
    await view.goto("/receipts/mileage");
    await view.getByLabel("Period").selectOption("all");
    await expect(view.getByTestId("trip-row")).toHaveCount(3);
    await a11y(view);
    expect(await noHorizontalScroll(view)).toBe(true);
    // The usual trips as they are renamed and removed.
    await view.getByTestId("usual-trips").getByRole("button", { name: "Edit" }).click();
    await expect(view.getByRole("button", { name: "Rename Lunch run" })).toBeVisible();
    await a11y(view);
    expect(await noHorizontalScroll(view)).toBe(true);
    await shot(view, `usual-${name}`);
    await view.getByTestId("usual-trips").getByRole("button", { name: "Done" }).click();
    await view.evaluate(() => window.scrollTo(0, 0));
    await shot(view, `list-${name}`);
  }
  await wide.goto("/receipts/mileage/new");
  await wide.getByRole("group", { name: "Shortcuts for From" }).getByRole("button", { name: "Church" }).click();
  await wide.getByLabel("To", { exact: true }).fill("maple");
  await wide.getByTestId("place-results").getByRole("button", { name: /Maple Diner/ }).click();
  await expect(wide.getByLabel("Miles, one way")).toHaveValue("12.4");
  await wide.getByRole("button", { name: "Round trip" }).click();
  await wide.getByLabel("What was it for?").fill("Youth lunch");
  await a11y(wide);
  await shot(wide, "log-desktop");

  // Story 21.9: a spot no service can name is kept, gives miles, and is saved under what the person types.
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.0512, longitude: -89.6 });
  await page.goto("/receipts/mileage/new");
  await page.getByRole("group", { name: "Shortcuts for From" }).getByRole("button", { name: "Church" }).click();
  await page.getByRole("group", { name: "Shortcuts for To" }).getByRole("button", { name: "Here" }).click();
  const to = page.getByRole("group", { name: "To", exact: true });
  await expect(to).toContainText("Current location");
  // One line on a phone.
  expect((await to.getByText("Current location").boundingBox())!.height).toBeLessThan(30);
  await expect(page.getByLabel("Miles, one way")).toHaveValue("12.4");
  await a11y(page);
  if (SHOTS) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: `${SHOTS}/built-here-${scheme}-phone.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    }
    await page.emulateMedia({ colorScheme: null });
  }
  await page.getByRole("button", { name: /^Save trip/ }).click();
  await expect(to.getByRole("alert")).toHaveText("Give this place a name.");
  await expect(to.getByLabel("What is this place?")).toBeFocused();
  await to.getByLabel("What is this place?").fill("Food pantry");
  await expect(page.getByLabel("Miles, one way")).toHaveValue("12.4");
  await page.getByRole("button", { name: /^Save trip/ }).click();
  await expect(page.getByTestId("mileage-total")).toBeVisible();
  const spot = (await pool.query(`SELECT to_lat, to_lon FROM receipt_trip WHERE to_label = 'Food pantry'`)).rows;
  expect(spot.map((r) => [Number(r.to_lat), Number(r.to_lon)])).toEqual([[40.0512, -89.6]]);

  await clear(pool);
  await pool.end();
  await desktop.close();
  await context.close();
});
