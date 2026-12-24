import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 22.2: the lead makes a design brief for an item with slides and a postcard, copies an answer, moves the work
 * through its states, and sees it in To do, This week and Home. Made-up people and events.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "priya.design.e2e@example.org";
const HELPER = "noel.design.e2e@example.org";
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
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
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

const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page: Page, name: string, show?: string) => {
  if (!SHOTS) return;
  await settled(page);
  if (show) await page.getByTestId(show).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/built-design-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};

test("the lead briefs the design team and follows the work", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Priya Nand", true],
    [HELPER, "Noel Brandt", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access) VALUES ($1, $2, $3, true, 'staff', true, $4) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  // Print is out of use since migration 0081; what a place can do is the same for any.
  await pool.query("UPDATE communication_place SET in_use = true WHERE name = 'Print'");
  const sunday = dayInWeek(weekStart(churchDate(new Date())), 0);

  const desk = await signedIn(browser, LEAD, false);
  const phone = await signedIn(browser, LEAD, true);

  await desk.goto("/settings/communications/access", { waitUntil: "networkidle" });
  await desk.getByRole("radio", { name: /Everyone/ }).check();
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByTestId("saved-message")).toBeVisible();
  await desk.goto("/settings/communications/design-site", { waitUntil: "networkidle" });
  await desk.getByLabel("Address of the design team’s form").fill("https://design.example.org/new");
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByTestId("saved-message")).toBeVisible();

  const add = async (title: string, date: string, level: number, owner?: string) => {
    await desk.goto("/communications/add", { waitUntil: "networkidle" });
    await desk.getByLabel("What is it?").fill(title);
    await desk.getByLabel("Date", { exact: true }).fill(date);
    await desk.locator("input[name=level]").nth(level - 1).check();
    if (owner) await desk.getByLabel("Who has it").selectOption({ label: owner });
    await desk.getByRole("button", { name: "Add it" }).click();
    await expect(desk).toHaveURL(/added=1/);
    return desk.url().replace(/\?.*/, "");
  };
  // Something close, so there is work due now; and the one that gets designed, far enough off to be on time.
  await add("Volunteer lunch", addDays(sunday, 8), 2, "Noel Brandt");
  await add("Winter retreat", addDays(sunday, 9), 4);
  const item = await add("Trivia Night", addDays(sunday, 40), 3);

  // A place taken off while the design choices are open must not stop them being saved.
  await desk.goto(await add("Neighborhood breakfast", addDays(sunday, 47), 1), { waitUntil: "networkidle" });
  const open = desk.getByTestId("design-card");
  await open.getByRole("button", { name: "This needs design" }).click();
  await expect(open.getByRole("checkbox", { name: "Social" })).toBeChecked();
  await desk.locator('[data-testid="item-place"][data-place="Social"]').getByRole("button", { name: /^Change/ }).click();
  await desk.getByRole("button", { name: "Remove this place" }).click();
  await expect(open.getByRole("checkbox", { name: "Social" })).toHaveCount(0);
  await open.getByRole("button", { name: "Make the brief" }).click();
  await expect(open.getByRole("link", { name: "See the brief" })).toBeVisible();
  await pool.query(`DELETE FROM communication_item WHERE title = 'Neighborhood breakfast'`);

  // A postcard, then design work for the slides, the social post and the postcard.
  await desk.goto(item, { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "Add a place" }).click();
  await desk.getByRole("combobox", { name: /^Place/ }).selectOption({ label: "Print" });
  await desk.getByLabel("Ready by").fill(addDays(sunday, 30));
  await desk.getByRole("button", { name: "Add", exact: true }).last().click();
  const print = desk.locator('[data-testid="item-place"][data-place="Print"]');
  await expect(print).toBeVisible();
  const card = desk.getByTestId("design-card");
  await card.getByRole("button", { name: "This needs design" }).click();
  await expect(card.getByRole("checkbox", { name: "Lobby slides" })).toBeChecked();
  await expect(card.getByRole("checkbox", { name: "Print" })).toBeChecked();
  await card.getByRole("button", { name: "Make the brief" }).click();
  await expect(card.getByRole("link", { name: "See the brief" })).toBeVisible();
  await expect(card.getByRole("link", { name: /Design site/ })).toHaveAttribute("rel", "noopener");

  // The brief: what is filled, what only a person knows, and copying.
  await card.getByRole("link", { name: "See the brief" }).click();
  await expect(desk.getByRole("heading", { name: "Design brief", level: 1 })).toBeVisible();
  await expect(desk.getByLabel("Title")).toHaveValue("Trivia Night");
  await expect(desk.getByRole("checkbox", { name: "4x6 postcard" })).toBeChecked();
  await expect(desk.getByRole("checkbox", { name: "1920x1080" })).toBeChecked();
  await desk.getByLabel("What are you looking for?").fill("Bright and playful, easy to read from the back row.");
  await desk.getByLabel("Designs you like").fill("Last year’s trivia slide");
  await desk.getByRole("group", { name: "Is the text final?" }).getByRole("radio", { name: "Yes" }).check();
  await desk.getByRole("group", { name: "Do you need stock photos?" }).getByRole("radio", { name: "No" }).check();
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByTestId("saved-message")).toBeVisible();
  await settled(desk);
  await desk.getByRole("button", { name: /^Copy\s*: Title$/ }).click();
  await expect(desk.getByTestId("saved-message")).toContainText("Copied");
  expect(await desk.evaluate(() => navigator.clipboard.readText())).toBe("Trivia Night");
  await a11y(desk);
  await shot(desk, "brief-desktop");
  await phone.goto(`${item}/brief`);
  await expect(phone.getByRole("heading", { name: "Design brief", level: 1 })).toBeVisible();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "brief-phone");

  // To do, before it is sent: the step is listed.
  await desk.goto("/communications/to-do");
  await expect(desk.getByTestId("to-do-row").filter({ hasText: "Send to the design team" })).toContainText("Trivia Night");
  await desk.goto(`${item}/brief`, { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "I’ve sent it" }).click();
  await expect(desk.getByRole("heading", { name: "With design", level: 2 })).toBeVisible();

  await desk.goto(item, { waitUntil: "networkidle" });
  await expect(print).toContainText("With design");
  await a11y(desk);
  await shot(desk, "item-desktop");
  await phone.goto(item);
  await expect(phone.getByTestId("design-card")).toContainText("A draft came back");
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "item-phone", "design-card");

  // This week, on the week the slides start.
  const slides = `/communications?week=${weekStart(addDays(sunday, 28))}`;
  const lobby = (page: Page) => page.locator('[data-testid="place-block"][data-place="Lobby slides"]');
  for (const [page, size] of [
    [desk, "desktop"],
    [phone, "phone"],
  ] as const) {
    await page.goto(slides);
    await expect(lobby(page)).toContainText("With design");
    await a11y(page);
    await shot(page, `this-week-${size}`, size === "phone" ? "plan-row" : undefined);
  }

  await desk.goto(item, { waitUntil: "networkidle" });
  await card.getByRole("button", { name: "A draft came back" }).click();
  await expect(print).toContainText("Draft back");
  await desk.goto(slides);
  await expect(lobby(desk)).toContainText("Draft back");
  await desk.goto(item, { waitUntil: "networkidle" });
  await card.getByRole("button", { name: "Approve it" }).click();
  await expect(print).toContainText("To do");
  await expect(card).toContainText("Approved. Each place is back to do");

  // To do: mine first, and marking ready without leaving.
  for (const [page, size] of [
    [desk, "desktop"],
    [phone, "phone"],
  ] as const) {
    await page.goto("/communications/to-do", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Yours", "Everyone else’s"]);
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `to-do-${size}`);
  }
  const rows = desk.getByTestId("to-do-row");
  const before = await rows.count();
  await rows.getByRole("button", { name: /Mark ready/ }).first().click();
  await expect(rows).toHaveCount(before - 1);
  await expect(desk).toHaveURL(/to-do/);

  // Home: one's own work that is due or late. One of them is due today, whatever weekday the test runs on.
  await pool.query(
    `WITH one AS (SELECT p.id FROM communication_item_place p JOIN communication_item i ON i.id = p.item_id WHERE i.title = 'Winter retreat' AND p.state = 'to_do' LIMIT 1)
     INSERT INTO communication_item_date (id, item_place_id, day, by_hand) SELECT $1, id, $2, true FROM one ON CONFLICT DO NOTHING`,
    [uuidv7(), churchDate(new Date())],
  );
  await phone.goto("/");
  await expect(phone.getByTestId("home-communications").filter({ hasText: "Winter retreat" }).first()).toBeVisible();
  await shot(phone, "home-phone", "home-communications");

  // Every entry of the bar fits on the narrowest phone.
  await phone.setViewportSize({ width: 320, height: 640 });
  await phone.goto("/communications/to-do");
  const bar = phone.getByRole("navigation", { name: "Sections" }).getByRole("link");
  await expect(bar).toHaveText(["Home", "This week", "Calendar", "To do", "Requests"]);
  for (const link of await bar.all()) expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await noHorizontalScroll(phone)).toBe(true);
  await shot(phone, "to-do-320");

  // Leave the module closed for the specs that follow.
  await pool.query("UPDATE communication_place SET in_use = false WHERE name = 'Print'");
  await clear(pool);
  await pool.end();
});
