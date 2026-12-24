import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { OLD, oldBackup, storyTables } from "../fixtures/old-backup";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.6: the whole walk of moving from the old receipt app, with a small made-up backup, and taking it back.
 * Set SHOTS to a folder to keep the pictures.
 */

const EMAIL = "morgan.mover.e2e@example.org";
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

const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const SIZES = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

/** The screen as it is, at both sizes: the viewport with `heading` near the top, not the whole page. */
async function shot(page: Page, name: string, heading?: string) {
  if (!SHOTS) return;
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    if (heading) await page.getByRole("heading", { name: heading }).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 140));
    else await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/built-move-${name}-${size}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  }
  await page.setViewportSize(SIZES.desktop);
}

// Other receipt specs run in the same database and expect these empty.
const TABLES = [
  "receipt_hand_in_item",
  "receipt_hand_in",
  "receipt_account_choice",
  "receipt",
  "receipt_trip",
  "receipt_usual_trip",
  "receipt_person",
  "receipt_account",
  "receipt_chart_year",
  "receipt_mileage_rate",
  "receipt_settings",
];
async function clear(pool: Pool) {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
}

/** The move can be taken back only while nobody but the admins has Receipts: people of other specs get it back afterwards. */
let held: { id: string; receipts_level: string }[] = [];
test.beforeAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  held = (await pool.query(`SELECT id, receipts_level FROM "user" WHERE app_role <> 'admin' AND receipts_level <> 'off'`)).rows;
  await pool.query(`UPDATE "user" SET receipts_level = 'off' WHERE id = ANY($1)`, [held.map((r) => r.id)]);
  await pool.end();
});

test.afterAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  for (const r of held) await pool.query(`UPDATE "user" SET receipts_level = $2 WHERE id = $1`, [r.id, r.receipts_level]);
  await clear(pool);
  await pool.end();
});

test("an admin moves a backup of the old app, compares, and takes it back", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  const addUser = (name: string, email: string, role: string) =>
    pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level, receipts_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END, CASE $4::app_role WHEN 'admin' THEN 'setup' ELSE 'off' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role]);
  await addUser("Morgan Mover", EMAIL, "admin");
  await addUser(OLD.sam.name, OLD.sam.email, "staff");

  const made = storyTables();
  const backup = { name: "receipts-backup.zip", mimeType: "application/zip", buffer: Buffer.from(await oldBackup(made.tables, made.files)) };

  const context = await browser.newContext({ viewport: SIZES.desktop, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await context.newPage();
  await signIn(page, EMAIL);
  await page.goto("/settings/receipts");
  await page.getByRole("link", { name: "Move from the old app" }).click();
  await expect(page.getByRole("heading", { name: "Move from the old app", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Take it back" })).toHaveCount(0);
  await a11y(page);
  await shot(page, "1-choose");

  await page.getByLabel("Backup file").setInputFiles(backup);
  await expect(page.getByRole("heading", { name: "Who is who" })).toBeVisible();
  // Matched by email; the one with no portal account is left out.
  await expect(page.getByLabel("Sam Shoebox is")).not.toHaveValue("");
  await expect(page.getByLabel("Lee Later is")).toHaveValue("");
  await a11y(page);
  await shot(page, "2-who");

  await page.getByRole("button", { name: "Check before moving" }).click();
  await expect(page.getByRole("heading", { name: "Check before moving" })).toBeVisible();
  await expect(page.getByText("Adds 6 receipts, 5 files, 4 trips and 1 usual trip.")).toBeVisible();
  expect((await pool.query("SELECT count(*)::int AS n FROM receipt")).rows[0].n).toBe(0);
  await a11y(page);
  await shot(page, "3-check");

  // The first file is held back while its picture is taken.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let holding = true;
  await page.route("**/settings/receipts/move/file", async (route) => {
    if (holding) await held;
    holding = false;
    await route.continue();
  });
  await page.getByRole("button", { name: "Move now" }).click();
  await expect(page.getByText(/sending file 1 of \d+/)).toBeVisible();
  await a11y(page);
  await shot(page, "4-move");
  release();

  await expect(page.getByRole("heading", { name: "Compare" })).toBeVisible({ timeout: 60_000 });
  // The backup lacks one file, and that is named.
  await expect(page.getByText("Something is not the same. It is named below.")).toBeVisible();
  await expect(page.getByText(/of its files did not move/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "$160.10" })).toHaveCount(2);
  await a11y(page);
  await shot(page, "5-compare");
  await shot(page, "5-compare-tables", "Sam Shoebox");
  expect((await pool.query("SELECT count(*)::int AS n FROM receipt")).rows[0].n).toBe(6);

  await page.getByRole("heading", { name: "Take it back" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByRole("dialog")).toContainText("6 receipts, 4 trips and 1 usual trip");
  await a11y(page);
  await shot(page, "6-take-back");
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText("Taken back: 6 receipts, 4 trips and 1 usual trip were removed, with their files.")).toBeVisible();
  expect((await pool.query("SELECT count(*)::int AS n FROM receipt")).rows[0].n).toBe(0);
  for (const size of Object.values(SIZES)) {
    await page.setViewportSize(size);
    expect(await noHorizontalScroll(page)).toBe(true);
  }
  await context.close();
  await pool.end();
});
