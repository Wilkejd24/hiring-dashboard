import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "share.manager@example.org";


type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured)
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
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
  await page.goto("/roles");
}

async function createDraftRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  return hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
}

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}



const TITLE = "Share Worship Leader";

test("share a job: staff Share menu, phone share sheet, public Share this job, copy fallback", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Shay Share", HM_EMAIL],
  );
  const context = await browser.newContext();
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createOpenRole(hm, TITLE);
  const draftId = await createDraftRole(hm, "Share Secret Draft");
  await pool.query(`UPDATE role SET takes_applications = true, public_description = 'Lead **worship**.' WHERE id = $1`, [roleId]);
  const url = new URL(hm.url()).origin + `/jobs/${roleId}`;

  // E12-REQ-14: the menu on a laptop.
  await hm.addInitScript(() => {
    (navigator as unknown as { share?: unknown }).share = undefined;
  });
  await hm.goto(`/roles/${roleId}/setup`);
  const share = hm.getByTestId("share-posting");
  await expect(share).toHaveText("Share");
  await expect(share).toHaveAttribute("aria-haspopup", "menu");
  await expect(share).toHaveAttribute("aria-expanded", "false");
  await share.click();
  await expect(share).toHaveAttribute("aria-expanded", "true");
  const menu = hm.getByRole("menu", { name: "Share this job" });
  const items = menu.getByRole("menuitem");
  await expect(items).toHaveText(["LinkedIn (opens in a new tab)", "Facebook (opens in a new tab)", "X (opens in a new tab)", "Email"]);
  const enc = encodeURIComponent(url);
  await expect(items.nth(0)).toHaveAttribute("href", `https://www.linkedin.com/sharing/share-offsite/?url=${enc}`);
  await expect(items.nth(1)).toHaveAttribute("href", `https://www.facebook.com/sharer/sharer.php?u=${enc}`);
  await expect(items.nth(2)).toHaveAttribute("href", `https://x.com/intent/post?url=${enc}&text=${encodeURIComponent(TITLE + " at Christ Community Church")}`);
  await expect(items.nth(3)).toHaveAttribute("href", `mailto:?subject=${encodeURIComponent(TITLE + " at Christ Community Church")}&body=${enc}`);
  for (const i of [0, 1, 2]) {
    await expect(items.nth(i)).toHaveAttribute("target", "_blank");
    await expect(items.nth(i)).toHaveAttribute("rel", "noopener noreferrer");
  }
  for (const i of [0, 1, 2, 3]) expect(await items.nth(i).getAttribute("href")).not.toMatch(/utm_|ref=/);
  await expectNoSeriousA11yIssues(hm);
  // Keyboard: focus starts on the first item, arrows move, Escape closes and returns focus.
  await expect(items.nth(0)).toBeFocused();
  await hm.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await hm.keyboard.press("ArrowUp");
  await hm.keyboard.press("ArrowUp");
  await expect(items.nth(3)).toBeFocused();
  await hm.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(share).toBeFocused();
  await hm.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await hm.keyboard.press("Escape");
  await share.click();
  await hm.keyboard.press("End");
  await expect(items.nth(3)).toBeFocused();
  await hm.keyboard.press("Home");
  await expect(items.nth(0)).toBeFocused();
  await hm.keyboard.press("Escape");
  // Below 760px Share is in the role's menu; its targets open in place and fit a 320px screen.
  await hm.setViewportSize({ width: 320, height: 700 });
  await expect(share).toBeHidden();
  await hm.getByRole("button", { name: "Role menu" }).click();
  const roleMenu = hm.getByRole("menu", { name: "Role menu" });
  await roleMenu.getByRole("menuitem", { name: "Share this job" }).click();
  await expect(roleMenu.getByRole("menuitem", { name: /^LinkedIn/ })).toHaveAttribute("href", `https://www.linkedin.com/sharing/share-offsite/?url=${enc}`);
  const menuBox = (await roleMenu.boundingBox())!;
  expect(menuBox.x).toBeGreaterThanOrEqual(0);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(320);
  await expectNoSeriousA11yIssues(hm);
  await hm.keyboard.press("Escape");
  await hm.setViewportSize({ width: 1280, height: 720 });

  // A draft has no Share control.
  await hm.goto(`/roles/${draftId}/setup`);
  await expect(hm.getByTestId("share-posting")).toHaveCount(0);

  // E12-REQ-14: a phone with a share sheet gets it, not the menu.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, storageState: await context.storageState() });
  const staffPhone = await phone.newPage();
  await staffPhone.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    (navigator as unknown as { share: (d: unknown) => Promise<void> }).share = async (d) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
  await staffPhone.goto(`/roles/${roleId}/setup`);
  await staffPhone.getByRole("button", { name: "Role menu" }).click();
  await staffPhone.getByRole("menuitem", { name: "Share this job" }).click();
  await expect(staffPhone.getByTestId("share-menu")).toHaveCount(0);
  expect(await staffPhone.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ title: `${TITLE} · Christ Community Church`, url }]);
  await phone.close();
  await context.close();

  // E12-REQ-15: the public page, laptop, no share sheet: copy and announce.
  const visitor = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await visitor.newPage();
  await page.addInitScript(() => {
    (navigator as unknown as { share?: unknown }).share = undefined;
  });
  await page.goto(`/jobs/${roleId}`);
  const aside = page.getByTestId("job-summary");
  await aside.getByRole("button", { name: "Share this job" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await expectNoSeriousA11yIssues(page);

  // The clipboard is refused: the link is shown, selected.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true });
  });
  await page.goto(`/jobs/${roleId}`);
  await page.getByTestId("job-summary").getByRole("button", { name: "Share this job" }).click();
  const field = page.getByLabel("Link to this job");
  await expect(field).toHaveValue(url);
  expect(await field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0))).toBe(url);
  await visitor.close();

  // The phone: full width under Apply, 44px, share sheet used when present.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const publicPhone = await mobile.newPage();
  await publicPhone.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    (navigator as unknown as { share: (d: unknown) => Promise<void> }).share = async (d) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
  await publicPhone.goto(`/jobs/${roleId}`);
  const phoneShare = publicPhone.getByRole("button", { name: "Share this job" });
  await expect(phoneShare).toBeVisible();
  const box = (await phoneShare.boundingBox())!;
  const apply = (await publicPhone.locator("#apply-top").boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(box.width - apply.width)).toBeLessThan(2);
  expect(box.y).toBeGreaterThan(apply.y);
  await expectNoSeriousA11yIssues(publicPhone);
  await phoneShare.click();
  expect(await publicPhone.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ title: `${TITLE} · Christ Community Church`, url }]);
  expect(await publicPhone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await mobile.close();

  await pool.end();
});

test("the preview page has no Share this job", async ({ browser }) => {
  test.setTimeout(120_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const context = await browser.newContext();
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const id = await createOpenRole(hm, "Share Preview Role");
  await pool.query(`UPDATE role SET takes_applications = true, public_description = 'Text.' WHERE id = $1`, [id]);
  await hm.goto(`/roles/${id}/preview`);
  await expect(hm.getByRole("heading", { level: 1, name: "Share Preview Role" })).toBeVisible();
  await expect(hm.getByRole("button", { name: "Share this job" })).toHaveCount(0);
  await context.close();
  await pool.end();
});
