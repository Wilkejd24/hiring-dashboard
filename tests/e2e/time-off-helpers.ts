import { readFile } from "node:fs/promises";
import { expect, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_EMAIL_FILE } from "../../playwright.config";

/** What the browser specs of time off share. Set SHOTS to a folder to keep the pictures. */

export const SHOTS = process.env.SHOTS;

export const emailsTo = async (address: string) =>
  (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; subject: string; text: string })
    .filter((m) => m.to === address);

export async function signedIn(browser: Browser, email: string, { width = 390, dark = false } = {}): Promise<Page> {
  const phone = width < 760;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone, colorScheme: dark ? "dark" : "light" });
  const page = await context.newPage();
  // A time off email can arrive at the same moment: only one with a sign-in link is the sign-in email.
  const links = async () => (await emailsTo(email)).flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
  const before = (await links()).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await links()).length).toBeGreaterThan(before);
  const link = (await links()).at(-1)!;
  await page.goto(link);
  await expect(page).toHaveURL(/\/(roles)?$/);
  return page;
}

export async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await settled(page);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${SHOTS}/built-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
}

/** Home arrives in pieces: not looked at until the last placeholder is gone. */
export const settled = (page: Page) => expect(page.getByTestId("page-loading")).toHaveCount(0);
export const toast = (page: Page) => page.getByTestId("saved-message");
export const sheet = (page: Page) => page.getByTestId("ask-time-off");
export const nav = (page: Page) => page.getByRole("navigation", { name: (page.viewportSize()?.width ?? 0) < 760 ? "Sections" : "Main" });

/** Presses a day in the open sheet, going on to its month first. */
export async function press(page: Page, day: string, open = sheet(page)) {
  // The sheet's code is fetched when first opened: count no months before its own is drawn.
  await expect(open.locator("[data-day]").first()).toBeVisible();
  const button = open.locator(`[data-day="${day}"]`);
  for (let i = 0; i < 3 && (await button.count()) === 0; i++) await open.getByRole("button", { name: "Month after" }).click();
  await button.click();
}

/** A made-up person who has put "Getting started" away. */
export async function person(pool: Pool, email: string, name: string, role: string, levels: [string, string, string] = ["off", "own", "view"]) {
  const id = uuidv7();
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level, receipts_level, communications_level) VALUES ($1, $2, $3, true, $4, true, $5, $6, $7)`,
    [id, name, email, role, ...levels],
  );
  await pool.query(`INSERT INTO getting_started (user_id, item, state) VALUES ($1, 'card', 'done')`, [id]);
  return id;
}
