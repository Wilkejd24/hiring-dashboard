import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_FILE_STORE_DIR } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 19.9: a made-up person is deactivated, and an admin sees what is left, fills in a receipt, hands in for them
 * and turns a committee link off. Every person, place and amount is made up. Set SHOTS to a folder to keep the
 * pictures.
 */

const LEAVER = "robin.leaving.e2e@example.org";
const BOOKKEEPER = "blair.leaving.e2e@example.org";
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
/** Checked in light and in dark: the contrast differs. */
const a11y = async (page: Page) => {
  await settled(page);
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
    await expectNoSeriousA11yIssues(page);
  }
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** One picture at a laptop's size and one at a phone's, of the whole page. */
async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  await settled(page);
  for (const [suffix, width, height] of [["laptop", 1280, 900], ["phone", 390, 844]] as const) {
    // As tall as the page, so the bars that stay on screen sit at its top and bottom.
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    const whole = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height: Math.max(height, whole) });
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme });
      const mode = colorScheme === "dark" ? "-dark" : "";
      await page.screenshot({ path: `${SHOTS}/built-leaving-${name}-${suffix}${mode}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

const RECEIPT_TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt_split", "receipt_file", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_settings"];

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const day = (n: number) => `${today.slice(0, 8)}${String(n).padStart(2, "0")}`;

test("an admin sees what someone left, hands it in and finishes up", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const [role, version, applicant, application, link, interview, calendar] = [uuidv7(), uuidv7(), uuidv7(), uuidv7(), uuidv7(), uuidv7(), uuidv7()];
  try {
    for (const table of RECEIPT_TABLES) await pool.query(`DELETE FROM ${table}`);
    await signIn(page, E2E_ADMIN_EMAIL);
    const admin = (await pool.query(`UPDATE "user" SET finance_access = true WHERE email = $1 RETURNING id`, [E2E_ADMIN_EMAIL])).rows[0].id as string;
    const leaver = (
      await pool.query(
        `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level, receipts_level) VALUES ($1, 'Robin Example', $2, true, 'hiring_manager', true, 'manage', 'own')
         ON CONFLICT (email) DO UPDATE SET active = true RETURNING id`,
        [uuidv7(), LEAVER],
      )
    ).rows[0].id as string;

    // Receipts: one ready, one only a photo, and a trip.
    const year = Number(today.slice(0, 4));
    const account = uuidv7();
    await pool.query(`INSERT INTO receipt_chart_year (year) VALUES ($1)`, [year]);
    await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, $2, '5120', 'Office supplies')`, [account, year]);
    await pool.query(`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES ($1, $2, 7000)`, [uuidv7(), `${year}-01-01`]);
    const ready = uuidv7();
    await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, draft) VALUES ($1, $2, $3, 4210, 'Paper Lantern Supply', 'own', false)`, [ready, leaver, day(3)]);
    await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, 4210)`, [uuidv7(), ready, account]);
    const photo = uuidv7();
    await pool.query(`INSERT INTO receipt (id, owner_id, vendor, paid_by) VALUES ($1, $2, 'Blue Kettle Cafe', 'own')`, [photo, leaver]);
    const drawing = await context.newPage();
    await drawing.setContent(`<body style="font:20px monospace;padding:24px"><p>BLUE KETTLE CAFE</p><p>Coffee for volunteers</p><p>TOTAL 18.00</p></body>`);
    const jpeg = await drawing.screenshot({ type: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 360, height: 300 } });
    await drawing.close();
    const key = `receipts/${crypto.randomUUID()}`;
    await mkdir(path.dirname(path.join(E2E_FILE_STORE_DIR, key)), { recursive: true });
    await writeFile(path.join(E2E_FILE_STORE_DIR, key), jpeg);
    await writeFile(`${path.join(E2E_FILE_STORE_DIR, key)}.json`, JSON.stringify({ contentType: "image/jpeg" }));
    await pool.query(
      `INSERT INTO receipt_file (id, receipt_id, kind, original_key, readable_key, media_type, size_bytes, sha256) VALUES ($1, $2, 'image', $3, $3, 'image/jpeg', $4, $5)`,
      [uuidv7(), photo, key, jpeg.length, photo],
    );
    await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, $3, 1070, true, 'Hospital visit', 'Church', 'Maple Diner')`, [uuidv7(), leaver, day(2)]);

    // A committee link, an interview ahead and the calendar.
    await pool.query(`INSERT INTO role (id, title, status, created_by, hiring_lead_id) VALUES ($1, 'Facilities Lead', 'open', $2, $3)`, [role, admin, leaver]);
    await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, '{}', $3)`, [version, role, admin]);
    await pool.query(`INSERT INTO person (id, name) VALUES ($1, 'Casey Candidate')`, [applicant]);
    await pool.query(`INSERT INTO application (id, role_id, person_id, setup_version_id, stage_id, origin) VALUES ($1, $2, $3, $4, $5, 'added')`, [application, role, applicant, version, uuidv7()]);
    await pool.query(`INSERT INTO share_link (id, role_id, label, token_hash, created_by) VALUES ($1, $2, 'Personnel committee', sha256($4::text::bytea), $3)`, [link, role, admin, link]);
    await pool.query(
      `INSERT INTO interview (id, application_id, title, status, starts_at, length_minutes, place_kind, place, via, scheduled_by) VALUES ($1, $2, 'Interview', 'scheduled', now() + interval '3 days', 60, 'phone', '555-0100', 'ics', $3)`,
      [interview, application, admin],
    );
    await pool.query(`INSERT INTO interview_interviewer (interview_id, user_id) VALUES ($1, $2)`, [interview, leaver]);
    await pool.query(
      `INSERT INTO calendar_connection (id, provider, google_email, scopes, refresh_token_sealed, status, connected_by, connected_at) VALUES ($1, 'google', 'calendar@example.org', 'x', '\\x00', 'connected', $2, now())`,
      [calendar, leaver],
    );

    // Still active: one line above the button, and nothing of the list.
    await page.goto(`/settings/users/${leaver}`);
    await expect(page.getByText("Signs them out everywhere at once")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Before you’re done" })).toHaveCount(0);
    await expect(page.getByText("Paper Lantern")).toHaveCount(0);
    await shots(page, "active");

    await page.getByText("Deactivate", { exact: true }).click();
    await page.getByRole("button", { name: "Deactivate person" }).click();
    await expect(page.getByRole("heading", { name: "Before you’re done" })).toBeVisible();
    const receipts = page.getByTestId("leaving-receipts");
    await expect(receipts.getByTestId("leaving-total")).toHaveText("2 receipts and 1 trip · $57.08");
    await expect(receipts).toContainText("Can’t be handed in yet: 1 needs checking.");
    await expect(page.getByTestId("leaving-links")).toContainText("Personnel committee");
    await expect(page.getByTestId("leaving-interviews")).toContainText("Casey Candidate");
    await expect(page.getByTestId("leaving-calendar")).toContainText("Calendar settings");
    await a11y(page);
    await shots(page, "left");
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await noHorizontalScroll(page)).toBe(true);
    }

    // Finance who don't keep people have their own way in, to the same part and nothing else.
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access, receipts_level) VALUES ($1, 'Blair Bookkeeper', $2, true, 'staff', true, true, 'own')
       ON CONFLICT (email) DO UPDATE SET active = true, finance_access = true`,
      [uuidv7(), BOOKKEEPER],
    );
    const theirs = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const books = await theirs.newPage();
    await signIn(books, BOOKKEEPER);
    await books.goto("/receipts/finance");
    const card = books.getByTestId("finance-left");
    await expect(card).toContainText("2 receipts and 1 trip");
    await a11y(books);
    await shots(books, "finance-card");
    await card.getByRole("link", { name: /Robin Example/ }).press("Enter");
    await expect(books.getByRole("heading", { name: "Robin Example", level: 1 })).toBeVisible();
    await expect(books.getByTestId("leaving-receipts")).toContainText("Paper Lantern Supply");
    await expect(books.getByTestId("leaving-links")).toHaveCount(0);
    await expect(books.getByText("Casey Candidate")).toHaveCount(0);
    await a11y(books);
    await shots(books, "finance-person");
    await books.setViewportSize({ width: 320, height: 800 });
    expect(await noHorizontalScroll(books)).toBe(true);
    // Someone active: not found (the loading skeleton has already answered 200, so the words are what tell).
    await books.goto(`/receipts/finance/left/${admin}`);
    await expect(books.getByText("This page could not be found.")).toBeVisible();
    await expect(books.getByTestId("leaving-receipts")).toHaveCount(0);
    await theirs.close();

    // The photo, then what is missing, by keyboard.
    await receipts.getByRole("button", { name: "See receipt: Blue Kettle Cafe" }).click();
    await expect(page.getByRole("dialog").getByRole("img", { name: "Blue Kettle Cafe, page 1" })).toBeVisible();
    await page.keyboard.press("Escape");
    await receipts.getByLabel("Fill in: Blue Kettle Cafe").press("Enter");
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await receipts.getByLabel("Total").fill("18.00");
    await receipts.getByLabel("Date").fill(day(4));
    await receipts.getByLabel("Account").selectOption({ label: "5120 Office supplies" });
    await a11y(page);
    await receipts.getByRole("button", { name: "Save" }).press("Enter");
    await expect(receipts).not.toContainText("Can’t be handed in yet");

    await receipts.getByRole("button", { name: "Hand in for them" }).click();
    await expect(page.getByTestId("leaving-receipts")).toHaveCount(0);

    await page.getByRole("button", { name: "Turn off: Personnel committee, Facilities Lead" }).click();
    await page.getByRole("button", { name: "Turn off link" }).click();
    await expect(page.getByTestId("leaving-links")).toHaveCount(0);

    await pool.query(`UPDATE interview SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2 WHERE id = $1`, [interview, admin]);
    await pool.query(`DELETE FROM calendar_connection WHERE id = $1`, [calendar]);
    await page.reload();
    await expect(page.getByTestId("leaving-nothing")).toHaveText("Nothing left to do.");
    await a11y(page);
    await shots(page, "nothing");

    // Finance says so by their name, and who handed it in. The admin made it, and nobody else has finance access.
    await page.goto("/receipts/finance");
    const row = page.getByTestId("finance-row").filter({ hasText: "Robin Example" });
    await expect(row).toContainText("No longer on staff");
    await expect(row).toContainText("for them");
    await a11y(page);
    await shots(page, "finance");
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await noHorizontalScroll(page)).toBe(true);
  } finally {
    await pool.query(`DELETE FROM calendar_connection WHERE id = $1`, [calendar]);
    await pool.query(`DELETE FROM interview_interviewer WHERE interview_id = $1`, [interview]);
    await pool.query(`DELETE FROM interview WHERE id = $1`, [interview]);
    await pool.query(`DELETE FROM share_link WHERE id = $1`, [link]);
    await pool.query(`DELETE FROM application WHERE id = $1`, [application]);
    await pool.query(`DELETE FROM person WHERE id = $1`, [applicant]);
    await pool.query(`DELETE FROM role_setup_version WHERE id = $1`, [version]);
    await pool.query(`DELETE FROM role WHERE id = $1`, [role]);
    for (const table of RECEIPT_TABLES) await pool.query(`DELETE FROM ${table}`);
    await context.close();
    await pool.end();
  }
});
