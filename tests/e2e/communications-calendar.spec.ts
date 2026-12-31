import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { putOnPlan } from "./on-the-plan";

/**
 * Story 22.9: the lead connects Planning Center, sees which events have no plan, plans one from the filled-in form and
 * says another needs none; staff see the same weeks without the work behind them. Made-up people and events.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "avery.calendar.e2e@example.org";
const JAMIE = "jamie.calendar.e2e@example.org";
const STAFF = "morgan.calendar.e2e@example.org";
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
  await page.getByRole("button", { name: "Email me a code" }).click();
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
// The viewport, not the whole page, so the tab bar sits where it does on a phone.
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/calendar-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "planning_center_event", "planning_center_connection", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};


test("the calendar shows what is happening, what goes out for it, and what has no plan", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Avery Stone", true],
    [JAMIE, "Jamie Park", false],
    [STAFF, "Morgan Reed", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, onboarding_level, communications_level) VALUES ($1, $2, $3, true, $5, true, $4, CASE $5::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO UPDATE SET app_role = $5`, [uuidv7(), name, email, access, email === LEAD ? "admin" : "staff"]);
  }
  const today = churchDate(new Date());
  const sunday = dayInWeek(weekStart(today), 0);
  await putOnPlan(pool, { title: "Winter retreat", date: addDays(sunday, 5), level: 1, owner: JAMIE });
  await putOnPlan(pool, { title: "Volunteer training", date: addDays(sunday, 20), level: 2, owner: LEAD });
  await pool.query(`UPDATE communication_item_place p SET state = 'ready' FROM communication_place c WHERE p.place_id = c.id AND c.name = 'Lobby slides'`);
  // Social for the retreat is two days late: its only day has gone by.
  await pool.query(`DELETE FROM communication_item_date d USING communication_item_place p, communication_item i, communication_place c WHERE d.item_place_id = p.id AND p.item_id = i.id AND p.place_id = c.id AND i.title = 'Winter retreat' AND c.name = 'Social'`);
  await pool.query(`INSERT INTO communication_item_date (id, item_place_id, day) SELECT $1, p.id, $2 FROM communication_item_place p JOIN communication_item i ON i.id = p.item_id JOIN communication_place c ON c.id = p.place_id WHERE i.title = 'Winter retreat' AND c.name = 'Social'`, [uuidv7(), addDays(today, -2)]);
  await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, on_date, answers) SELECT $1, id, 'Pancake breakfast', 'Everyone', $2, '{"needs":["tell"]}' FROM "user" WHERE email = $3`, [uuidv7(), addDays(sunday, 27), JAMIE]);

  const desk = await signedIn(browser, LEAD, false);
  const phone = await signedIn(browser, LEAD, true);

  // Connecting is for admins, so the lead is one here. Not connected yet: the calendar works, and says what is missing.
  await desk.goto("/communications/calendar");
  await expect(desk.getByTestId("calendar-grid").getByRole("link", { name: /Pancake breakfast.*needs an answer/ })).toBeVisible();
  await desk.getByRole("link", { name: "Connect Planning Center" }).click();
  await expect(desk.getByRole("heading", { name: "Planning Center", exact: true })).toBeVisible();
  await a11y(desk);
  await shot(desk, "settings");
  await desk.waitForLoadState("networkidle");
  await desk.getByRole("button", { name: "Connect" }).click();
  await expect(desk.getByText("Paste the Secret.")).toBeVisible();
  await desk.getByLabel("Client ID").fill("made-up-id");
  await desk.getByLabel("Secret").fill("wrong");
  await desk.getByRole("button", { name: "Connect" }).click();
  await expect(desk.getByText(/didn’t accept these/)).toBeVisible();
  await desk.getByLabel("Secret").fill("made-up-secret");
  await desk.getByRole("button", { name: "Connect" }).click();
  await expect(desk.getByText("Connected", { exact: true }).first()).toBeVisible();
  await expect(desk.getByLabel("Secret")).toHaveCount(0);
  await shot(desk, "settings-connected");

  // The events with no plan, for whoever plans.
  await desk.goto("/communications/calendar", { waitUntil: "networkidle" });
  const card = desk.getByTestId("events-card");
  await expect(card).toContainText("2 events have no plan yet");
  await expect(card.getByTestId("event-row")).toHaveCount(2);
  const grid = desk.getByTestId("calendar-grid");
  await expect(grid.getByRole("link", { name: /Parent night.*No plan yet/ })).toBeVisible();
  await expect(grid.getByRole("link", { name: /Winter retreat\s*2 days late/ })).toBeVisible();
  await expect(desk.getByText("1 thing is late")).toBeVisible();
  await a11y(desk);
  await shot(desk, "desktop");
  if (SHOTS) {
    await desk.emulateMedia({ colorScheme: "dark" });
    await shot(desk, "desktop-dark");
    await desk.emulateMedia({ colorScheme: "light" });
  }
  await phone.goto("/communications/calendar");
  await expect(phone.getByTestId("events-card")).toBeVisible();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await a11y(phone);
  await shot(phone, "phone");
  await card.getByRole("button", { name: "Show them" }).click();
  await expect(card.getByTestId("left-out")).toContainText("Choir practice");
  await expect(card.getByTestId("left-out")).toContainText("Office closed for painting");

  // One that needs nothing leaves the list, and can come back.
  await card.getByRole("button", { name: /Doesn’t need it\s*: Serve day/ }).click();
  await expect(card).toContainText("1 event has no plan yet");
  await expect(card.getByTestId("left-out").getByRole("button", { name: /Put back\s*: Serve day/ })).toBeVisible();

  // An empty spot starts the Add window with its place and day (story 22.11), and it can be for an event.
  await grid.getByRole("button", { name: /^Add\s*: Social/ }).last().click();
  const add = desk.getByTestId("add-window");
  await expect(add.getByLabel("Social", { exact: true })).toBeChecked();
  await expect(add.getByLabel("Social day")).toHaveValue(dayInWeek(addDays(weekStart(today), 35), 4));
  await add.getByLabel("What is it?").fill("Bring a snack");
  await add.getByRole("button", { name: "Add details, if you want" }).click();
  await add.getByLabel(/Is it for an event/).selectOption({ index: 1 });
  await a11y(desk);
  await shot(desk, "add");
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(grid.getByRole("link", { name: /Bring a snack/ })).toHaveCount(1);
  await pool.query("DELETE FROM communication_item WHERE level IS NULL");
  await desk.goto("/communications/calendar", { waitUntil: "networkidle" });

  // Planning one: the form is filled in.
  await card.getByRole("link", { name: /Plan it\s*: Parent night/ }).click();
  await expect(desk.getByRole("heading", { level: 1, name: "Parent night" })).toBeVisible();
  await expect(desk.getByTestId("from-event")).toHaveText("The name, date, time and place are filled in from Planning Center.");
  // The table comes first, with what Planning Center knows already in.
  await desk.waitForLoadState("networkidle");
  await desk.getByTestId("kind-tell").click();
  await expect(desk.getByLabel("What is it for?")).toHaveValue("Parent night");
  await expect(desk.getByLabel("Where is it?")).toHaveValue("Room 12");
  await expect(desk.getByLabel(/^Date/)).not.toHaveValue("");
  await expect(desk.getByTestId("need-tell")).toBeVisible();
  await a11y(desk);
  await shot(desk, "plan-it");
  await desk.waitForLoadState("networkidle");
  await desk.getByLabel("Who is it for?").fill("Parents");
  await desk.getByLabel(/Why would someone want to come/).fill("A free evening while the kids play");
  await desk.getByLabel(/one thing they should do/).fill("Sign up");
  await desk.getByRole("checkbox", { name: "You choose" }).check();
  await desk.getByRole("button", { name: "Add request" }).click();
  await expect(desk).toHaveURL(/\/communications\/requests\/[0-9a-f-]{36}$/);
  await desk.goto("/communications/calendar");
  await expect(card).toContainText("Every event in the next 12 weeks has a plan.");
  await expect(grid.getByRole("link", { name: /Parent night/ })).toHaveCount(1);
  await expect(grid.getByRole("link", { name: /Parent night.*needs an answer/ })).toBeVisible();

  // Staff: the same weeks, and nothing about who is late or what has no plan.
  for (const size of ["phone", "desktop"] as const) {
    const staff = await signedIn(browser, size === "phone" ? JAMIE : STAFF, size === "phone");
    await staff.goto("/communications/calendar");
    const shown = staff.getByTestId(size === "phone" ? "calendar-list" : "calendar-grid");
    await expect(shown.getByRole("link", { name: /Winter retreat/ }).first()).toBeVisible();
    await expect(shown.getByText("Parent night")).toHaveCount(1);
    await expect(staff.getByTestId("events-card")).toHaveCount(0);
    await expect(staff.getByText(/late|No plan yet/)).toHaveCount(0);
    await expect(shown.getByText("Pancake breakfast")).toHaveCount(size === "phone" ? 1 : 0);
    expect(await noHorizontalScroll(staff)).toBe(true);
    await a11y(staff);
    await shot(staff, `staff-${size}`);
    await staff.context().close();
  }

  await clear(pool);
  await pool.end();
});
