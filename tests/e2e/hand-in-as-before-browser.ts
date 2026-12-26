// Signing in, opening and photographing pages for the hand-in-as-before spec.

import { readFile } from "node:fs/promises";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 21.11: with nobody holding finance access, handing in works as the old app did, on a phone and a laptop. Every
 * person, shop, place and address is made up, and emails go to a file. Set SHOTS to a folder to keep the pictures.
 */

export const SHOTS = process.env.SHOTS;
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
export const LAPTOP = { viewport: { width: 1280, height: 860 } };
export type Mail = { idempotencyKey?: string; to: string | string[]; cc?: string[]; subject: string; text: string; attachments?: { filename: string; content: string }[] };
export const mails = async () => (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Mail);
export const reports = async (subject: RegExp) => (await mails()).filter((m) => subject.test(m.subject));
/** Each person signs in once: many links in a minute are refused. */
export const sessions = new Map<string, Awaited<ReturnType<BrowserContext["cookies"]>>>();
export async function signIn(page: Page, email: string) {
  const kept = sessions.get(email);
  if (kept) return page.context().addCookies(kept);
  const sent = async () => (await mails()).filter((m) => m.to === email);
  const before = (await sent()).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await sent()).length).toBeGreaterThan(before);
  await page.goto((await sent()).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0]);
  await expect(page).toHaveURL(/\/(roles)?$/);
  sessions.set(email, await page.context().cookies());
}
export const open = async (browser: Browser, size: typeof PHONE | typeof LAPTOP) => (await browser.newContext({ ...size, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
export async function shot(page: Page, name: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(page);
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/built-as-before-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
}
