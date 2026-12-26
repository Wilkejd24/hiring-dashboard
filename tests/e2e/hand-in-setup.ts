// Signing pictures, made-up receipts and trips, and clearing them, for the hand-in spec.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_FILE_STORE_DIR } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

export const SHOTS = process.env.SHOTS;
export const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
export const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  // A sheet or button still fading in is read once it has arrived.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
};
/** The + in the middle of the tab bar sticks up above it; nothing of `locator` may sit under it. */
export async function clearOfAddButton(page: Page, locator: Locator) {
  const plus = (await page.getByRole("button", { name: "Add a receipt or trip" }).boundingBox())!;
  const other = (await locator.boundingBox())!;
  expect(other.y + other.height).toBeLessThanOrEqual(plus.y);
}
export const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// The viewport, not the whole page, so the tab bar and the dark bar sit where they do on a phone.
export const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-hand-in-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};
export const TABLES = ["receipt_hand_in_item", "receipt_hand_in", "receipt_account_choice", "receipt_split", "receipt_file", "receipt", "receipt_account", "receipt_chart_year", "receipt_trip", "receipt_mileage_rate", "receipt_settings"];
export const clear = async (pool: Pool) => {
  for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
};
/** The church's today, so that the seeded receipts fall in this month. */
export const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
export const day = (n: number) => `${today.slice(0, 8)}${String(n).padStart(2, "0")}`;
export async function person(pool: Pool, name: string, email: string, finance = false): Promise<string> {
  const made = await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access, receipts_level) VALUES ($1, $2, $3, true, 'staff', true, $4, 'own')
     ON CONFLICT (email) DO UPDATE SET finance_access = $4, active = true RETURNING id`,
    [uuidv7(), name, email, finance],
  );
  return made.rows[0].id;
}
/** A made-up picture of a receipt, drawn by the browser and kept where the server keeps files. */
export async function picture(page: Page, lines: string[]): Promise<Buffer> {
  await page.setContent(`<meta name="viewport" content="width=408"><body style="margin:0;width:360px;font:18px monospace;background:#fffdf8;padding:24px">${lines.map((l) => `<p>${l}</p>`).join("")}</body>`);
  return page.screenshot({ type: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 408, height: 560 } });
}
export async function receipt(pool: Pool, owner: string, account: string | null, vendor: string, date: string, cents: number, paidBy = "church_card", jpeg?: Buffer): Promise<string> {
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
export async function addFile(pool: Pool, receiptId: string, position: number, kind: "image" | "pdf", mediaType: string, bytes: Buffer) {
  const key = `receipts/${crypto.randomUUID()}`;
  const file = path.join(E2E_FILE_STORE_DIR, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  await writeFile(`${file}.json`, JSON.stringify({ contentType: mediaType }));
  await pool.query(`INSERT INTO receipt_file (id, receipt_id, kind, original_key, media_type, size_bytes, sha256, position) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [uuidv7(), receiptId, kind, key, mediaType, bytes.length, crypto.randomUUID(), position]);
}
/** Story 21.7: pictures of the viewer, beside the story's other pictures. */
export const reviewShot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await page.screenshot({ path: `${SHOTS}/built-finance-review-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};
export async function trip(pool: Pool, owner: string, date: string, miles: number, to: string, purpose: string) {
  await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, $3, $4, true, $5, 'Church', $6)`, [uuidv7(), owner, date, miles, purpose, to]);
}
