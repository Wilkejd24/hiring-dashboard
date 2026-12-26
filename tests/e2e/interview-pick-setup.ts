// People, the fake Google calendar and the candidate's page, for the interview-pick spec.

import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_GOOGLE_FAKE_FILE } from "../../playwright.config";
import { emailsTo } from "./outbox";

export const FAKE_OWNER = "calendar.fake@example.org";
export async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, appRole]);
}
export async function addCandidate(page: Page, name: string, email: string) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}
export const readFake = async () => JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8")) as { calls: { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null }[]; events: Record<string, unknown>; busy: { start: string; end: string }[] };
export async function patchFake(patch: Record<string, unknown>) {
  await mkdir(dirname(E2E_GOOGLE_FAKE_FILE), { recursive: true });
  let state: Record<string, unknown> = {};
  try {
    state = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  } catch {
    state = {};
  }
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...state, ...patch }));
}
/** A church date n days from today, `YYYY-MM-DD`. */
export function churchDayIn(days: number): string {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
export const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/**
 * Selects the first offered day that still has two times or more. Late in the church's day, today (the first day
 * offered) can have only one left, and the backup choice needs two.
 */
export async function openDayWithTwoTimes(picker: import("@playwright/test").Locator) {
  const days = picker.getByTestId("pick-day");
  for (let i = 0; i < (await days.count()); i++) {
    const day = days.nth(i);
    // Retried until the page has taken the tap (it may not be interactive yet).
    await expect(async () => {
      await day.click();
      await expect(day).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
    }).toPass();
    if ((await picker.getByTestId("pick-time-chip").count()) >= 2) return;
  }
  throw new Error("No offered day has two times.");
}
/** Opens the personal link from the newest "Pick a time" email to `address` in a fresh context. */
export async function openCandidate(browser: import("@playwright/test").Browser, address: string, width: number) {
  const mail = (await emailsTo(address)).filter((m) => m.subject === "Pick a time for your interview").at(-1)!;
  const link = mail.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  await page.goto(link);
  await expect(page).toHaveURL(/\/my$/);
  return page;
}
