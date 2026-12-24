import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 22.1: the lead opens Communications to everyone, adds level 1 things on a phone, sees one Sunday's stage over
 * its spots and moves one; plain staff then see the same plan with nothing to change. Made-up people and events.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "avery.comms.e2e@example.org";
const JAMIE = "jamie.comms.e2e@example.org";
const STAFF = "morgan.comms.e2e@example.org";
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

async function signedIn(browser: Browser, email: string, phone: boolean): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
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
  return page;
}

// The hidden ": Stage" after a button's words is read with or without a space before the colon.
const named = (words: string, of: string) => new RegExp(`^${words}\\s*: ${of}$`);
const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
// The viewport, not the whole page, so the tab bar sits where it does on a phone.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};

test("the lead plans a week and sorts out a full stage; staff see it", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Avery Stone", true],
    [JAMIE, "Jamie Park", false],
    [STAFF, "Morgan Reed", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access) VALUES ($1, $2, $3, true, 'staff', true, $4) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  // The Sunday this week ends on: both things below have the stage that day.
  const sunday = dayInWeek(weekStart(churchDate(new Date())), 0);

  const phone = await signedIn(browser, LEAD, true);
  const desk = await signedIn(browser, LEAD, false);

  // Closed to everyone at first; the settings open it.
  await phone.goto("/communications");
  await expect(phone.getByTestId("refused")).toBeVisible();
  await desk.goto("/settings/communications");
  await expect(desk).toHaveURL(/\/settings\/communications\/access$/);
  await desk.getByRole("radio", { name: /Everyone/ }).check();
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByTestId("saved-message")).toBeVisible();
  await desk.getByRole("navigation", { name: "Communications settings" }).getByRole("link", { name: "Places" }).click();
  await desk.getByRole("button", { name: named("Change", "Stage") }).click();
  await expect(desk.getByLabel("Spots a week")).toHaveValue("1");
  await desk.getByRole("button", { name: "Cancel" }).click();
  await a11y(desk);
  await desk.evaluate(() => window.scrollTo(0, 0));
  await shot(desk, "settings-desktop");
  await phone.goto("/settings/communications/places");
  await expect(phone.getByRole("heading", { name: "Places" })).toBeVisible();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "settings-phone");

  await phone.goto("/communications");
  await expect(phone.getByText("Nothing is on the plan yet")).toBeVisible();

  const add = async (title: string, date: string, level: number, owner?: string, pictures = false) => {
    // Waited for, so the form is live before it is typed in.
    await phone.goto("/communications/add", { waitUntil: "networkidle" });
    await phone.getByLabel("What is it?").fill(title);
    await phone.getByLabel("Date", { exact: true }).fill(date);
    await phone.locator("input[name=level]").nth(level - 1).check();
    if (owner) await phone.getByLabel("Who has it").selectOption({ label: owner });
    if (pictures) {
      await phone.getByLabel("Time (optional)").fill("6:30 pm");
      expect(await noHorizontalScroll(phone)).toBe(true);
      await a11y(phone);
      await phone.evaluate(() => window.scrollTo(0, 0));
      await shot(phone, "add-phone");
      await desk.goto("/communications/add");
      await shot(desk, "add-desktop");
    }
    await phone.getByRole("button", { name: "Add it" }).click();
    await expect(phone).toHaveURL(/added=1/);
    await expect(phone.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(phone.getByTestId("item-place").first()).toBeVisible();
  };
  await add("Alpha course", addDays(sunday, 15), 1, undefined, true);
  await add("Serve Day", addDays(sunday, 13), 2, "Jamie Park");
  await add("Family Game Night", addDays(sunday, 12), 3, "Jamie Park");
  await pool.query(
    `UPDATE communication_item_place p SET state = 'ready' FROM communication_item i, communication_place c
     WHERE p.item_id = i.id AND p.place_id = c.id AND i.title = 'Alpha course' AND c.name IN ('Stage', 'Pre-service slides', 'Lobby slides', 'Website')`,
  );

  // This week: the stage has one too many.
  const stage = (page: Page) => page.locator('[data-testid="place-block"][data-place="Stage"]');
  for (const [page, size] of [
    [phone, "phone"],
    [desk, "desktop"],
  ] as const) {
    await page.goto("/communications");
    await expect(stage(page).getByTestId("spots")).toHaveText("2 of 1: one too many");
    await expect(stage(page).getByTestId("plan-row")).toHaveCount(2);
    await expect(stage(page)).toContainText("Jamie Park");
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `this-week-${size}`);
  }

  for (const [page, size] of [
    [desk, "desktop"],
    [phone, "phone"],
  ] as const) {
    await page.goto("/communications/calendar");
    const shown = page.getByTestId(size === "phone" ? "calendar-list" : "calendar-grid");
    await expect(shown.getByRole("link", { name: /Alpha course/ }).first()).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `calendar-${size}`);
  }

  // Take Serve Day off the full stage. Its own two Sundays are both its days, so there is nowhere to move it.
  await phone.goto("/communications", { waitUntil: "networkidle" });
  await stage(phone).getByRole("button", { name: named("Take off", "Serve Day") }).click();
  await stage(phone).getByRole("button", { name: "Yes, take off" }).click();
  await expect(stage(phone).getByTestId("spots")).toHaveText("1 of 1");
  await expect(stage(phone).getByRole("button", { name: /Move to another week/ })).toHaveCount(0);

  // The item page: mark a place ready.
  await desk.goto("/communications");
  await desk.getByRole("link", { name: "Family Game Night" }).first().click();
  await expect(desk.getByRole("heading", { name: "Family Game Night", level: 1 })).toBeVisible();
  const social = desk.locator('[data-testid="item-place"][data-place="Social"]');
  await social.getByRole("button", { name: named("Mark ready", "Social") }).click();
  await expect(social.getByRole("button", { name: named("Not ready", "Social") })).toBeVisible();
  await a11y(desk);
  await shot(desk, "item-desktop");
  const item = desk.url();
  await phone.goto(item);
  await expect(phone.getByTestId("item-place").first()).toBeVisible();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "item-phone");

  // Plain staff: the same plan, nothing to change.
  for (const size of ["phone", "desktop"] as const) {
    const staff = await signedIn(browser, STAFF, size === "phone");
    await staff.goto("/communications");
    await expect(stage(staff).getByTestId("plan-row")).toHaveCount(1);
    await expect(staff.getByRole("link", { name: "Add", exact: true })).toHaveCount(0);
    await expect(staff.getByRole("button", { name: /Move to another week|Take off/ })).toHaveCount(0);
    await a11y(staff);
    await shot(staff, `staff-this-week-${size}`);
    await staff.goto(item);
    await expect(staff.getByTestId("item-place").first()).toBeVisible();
    await expect(staff.getByRole("button", { name: /Mark ready|Not ready|Change|Add a place/ })).toHaveCount(0);
    await expect(staff.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await staff.goto("/communications/add");
    await expect(staff.getByTestId("refused")).toBeVisible();
    await staff.context().close();
  }

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
