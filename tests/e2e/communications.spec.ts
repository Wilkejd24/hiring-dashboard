import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { putOnPlan } from "./on-the-plan";
import { pickKind } from "./request-pages";

/**
 * Story 22.1: the lead sees one Sunday's stage over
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
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, $4, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  // The Sunday this week ends on: both things below have the stage that day.
  const sunday = dayInWeek(weekStart(churchDate(new Date())), 0);

  const phone = await signedIn(browser, LEAD, true);
  const desk = await signedIn(browser, LEAD, false);

  await desk.goto("/settings/communications");
  await expect(desk).toHaveURL(/\/settings\/communications\/places$/);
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

  // How early to ask: a time too short is told, kept all the same, and what the form then says.
  for (const [page, size] of [
    [phone, "phone"],
    [desk, "desktop"],
  ] as const) {
    await page.goto("/settings/communications/deadlines", { waitUntil: "networkidle" });
    await expect(page.getByLabel("Most designs")).toHaveValue("2");
    // The name has the room, not the box beside it.
    expect((await page.getByLabel("Most designs").boundingBox())!.width).toBeLessThan(140);
    if (size === "phone") await page.getByLabel("A logo or a sermon series").selectOption("1 week");
    await expect(page.getByText("Shorter than the design team needs.")).toHaveCount(size === "phone" ? 1 : 0);
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    if (SHOTS) {
      // The whole page in one tall window, so the menu stays at its foot.
      const was = page.viewportSize()!;
      await page.setViewportSize({ width: was.width, height: size === "phone" ? 1640 : 1260 });
      await page.screenshot({ path: `${SHOTS}/built-deadlines-${size}.jpg`, type: "jpeg", quality: 85, animations: "disabled" });
      await page.setViewportSize(was);
    }
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("A logo or a sermon series")).toHaveValue("3");
  }
  await desk.getByLabel("Most designs").selectOption("4 weeks");
  for (const season of ["Easter", "Back to school", "Christmas"]) await desk.getByRole("checkbox", { name: season }).uncheck();
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk.getByTestId("saved-message")).toBeVisible();
  await desk.reload();
  await expect(desk.getByLabel("Most designs")).toHaveValue("4");
  await expect(desk.getByRole("checkbox", { name: "Easter" })).not.toBeChecked();
  // The church's own weeks are kept with a request as it is sent. The new form shows none (story 22.16), so they are read
  // where they still show: on changing it as a request sent with the older form.
  await desk.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await pickKind(desk, "design");
  await desk.getByLabel("What is it for?").fill("Harvest flyer");
  await desk.getByLabel("Who is it for?").fill("Our neighbors");
  await desk.getByRole("checkbox", { name: "Flyer, poster or card", exact: true }).check();
  await desk.getByRole("radio", { name: "Letter page" }).check();
  await desk.getByLabel(/Tell us about it/).fill("Something to hand out.");
  await desk.getByRole("group", { name: /words final/ }).getByRole("radio", { name: "Yes", exact: true }).check();
  await desk.getByLabel("What exact words must be on it?").fill("Harvest Night");
  await desk.getByLabel(/When do you need it/).fill(addDays(churchDate(new Date()), 20));
  await desk.getByRole("button", { name: "Add request" }).click();
  await expect(desk).toHaveURL(/\/communications\/requests\/[0-9a-f-]{36}$/);
  const sent = desk.url();
  await pool.query("UPDATE communication_request SET answers = answers - 'form' - 'first'");
  await desk.goto(`${sent}/edit`, { waitUntil: "networkidle" });
  await expect(desk.getByTestId("how-early")).toContainText("We ask for 4 weeks.");
  await pool.query("DELETE FROM communication_request");

  await phone.goto("/communications");
  await expect(phone.getByText("Nothing is on the plan yet")).toBeVisible();

  await putOnPlan(pool, { title: "Alpha course", date: addDays(sunday, 15), level: 1, owner: LEAD });
  await putOnPlan(pool, { title: "Serve Day", date: addDays(sunday, 13), level: 2, owner: JAMIE });
  await putOnPlan(pool, { title: "Family Game Night", date: addDays(sunday, 12), level: 3, owner: JAMIE });
  await pool.query(
    `UPDATE communication_item_place p SET state = 'ready' FROM communication_item i, communication_place c
     WHERE p.item_id = i.id AND p.place_id = c.id AND i.title = 'Alpha course' AND c.name IN ('Stage', 'Pre-service slides', 'Lobby slides', 'Website')`,
  );

  // This week, by channel: soonest first, and the stage has one too many.
  const stage = (page: Page) => page.locator('[data-testid="channel"][data-channel="Stage"]');
  for (const [page, size] of [
    [phone, "phone"],
    [desk, "desktop"],
  ] as const) {
    await page.goto("/communications");
    await expect(stage(page).getByTestId("over")).toContainText("There is room for one, and two are planned.");
    await expect(page.locator('[data-testid="channel"][data-channel="Slides"]').getByTestId("plan-row").filter({ hasText: "Alpha course" })).toContainText("Pre-service and lobby");
    await expect(stage(page).getByTestId("plan-row")).toHaveCount(2);
    // The name is beside the button, or under the title on a phone.
    await expect(stage(page).getByText(/Jamie$/).filter({ visible: true })).toHaveCount(1);
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `this-week-${size}`);
  }

  // Take Serve Day off the full stage. Its own two Sundays are both its days, so there is nowhere to move it.
  await phone.goto("/communications", { waitUntil: "networkidle" });
  await stage(phone).getByRole("button", { name: "Move one" }).click();
  await a11y(phone);
  await shot(phone, "this-week-move-phone");
  await stage(phone).getByRole("button", { name: named("Take off", "Serve Day") }).click();
  await stage(phone).getByRole("button", { name: "Yes, take off" }).click();
  await expect(stage(phone).getByTestId("over")).toHaveCount(0);
  await expect(stage(phone).getByTestId("plan-row")).toHaveCount(1);

  // One press gets a thing ready in both kinds of slides.
  const slide = desk.locator('[data-testid="channel"][data-channel="Slides"]').getByTestId("plan-row").filter({ hasText: "Serve Day" });
  await desk.goto("/communications", { waitUntil: "networkidle" });
  await expect(slide).toContainText("Pre-service and lobby");
  await slide.getByRole("button", { name: /^Mark ready/ }).click();
  await expect(slide.getByText("Ready", { exact: true })).toBeVisible();
  await expect(slide).toHaveCount(1);
  await desk.getByRole("link", { name: "Next week" }).click();
  await expect(desk.getByRole("heading", { name: "Next week", level: 1 })).toBeVisible();
  await a11y(desk);

  // Straight onto the plan (story 22.11): what it is and where it goes, and nothing else.
  for (const [page, size, title] of [
    [phone, "phone", "Nursery blankets"],
    [desk, "desktop", "Parking lot closed"],
  ] as const) {
    await page.goto("/communications", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const add = page.getByTestId("add-window");
    await expect(add.getByLabel("What is it?")).toBeFocused();
    await add.getByRole("button", { name: "Add", exact: true }).click();
    await expect(add.getByText("Choose where it goes.")).toBeVisible();
    await add.getByLabel("What is it?").fill(title);
    await add.getByLabel("Stage").check();
    await add.getByLabel("Slides").check();
    await expect(add.getByText("Choose where it goes.")).toHaveCount(0);
    // The stage is taken this Sunday, so it starts on a later one.
    await expect(add.getByLabel("Stage day")).not.toHaveValue(sunday);
    await expect(add.getByLabel("Slides day")).toHaveValue(sunday);
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `add-${size}`);
    await add.getByRole("button", { name: /^Another day\s*: Slides/ }).click();
    await expect(add.getByLabel("Slides day 2", { exact: true })).toHaveValue(addDays(sunday, 7));
    await add.getByRole("button", { name: "Add details, if you want" }).click();
    await add.getByLabel(/What should it say/).fill("Made-up words for this one.");
    await a11y(page);
    await add.getByRole("button", { name: "Add", exact: true }).scrollIntoViewIfNeeded();
    await shot(page, `add-details-${size}`);
    await add.getByRole("button", { name: "Add", exact: true }).click();
    await expect(add).toBeHidden();
    await expect(page.locator('[data-testid="channel"][data-channel="Slides"]').getByTestId("plan-row").filter({ hasText: title })).toContainText("Pre-service and lobby");
    await page.getByRole("link", { name: "See it" }).click();
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByTestId("item-notes")).toContainText("What it should say");
    await expect(page.getByText(/^Level/)).toHaveCount(0);
  }
  await a11y(desk);
  await desk.getByRole("link", { name: "Edit" }).click();
  await expect(desk.getByRole("group", { name: "Level" })).toHaveCount(0);
  await desk.waitForLoadState("networkidle");
  await desk.getByLabel("What is it?").fill("Parking lot open");
  await desk.getByRole("button", { name: "Save changes" }).click();
  await expect(desk.getByRole("heading", { name: "Parking lot open", level: 1 })).toBeVisible();
  expect((await pool.query("SELECT count(*)::int AS n FROM communication_request")).rows[0].n).toBe(0);
  await pool.query("DELETE FROM communication_item WHERE level IS NULL");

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
    await expect(staff.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
    await expect(staff.getByRole("button", { name: /Move one|Mark ready/ })).toHaveCount(0);
    await expect(stage(staff)).not.toContainText("Avery");
    await a11y(staff);
    await shot(staff, `staff-this-week-${size}`);
    await staff.goto(item);
    await expect(staff.getByTestId("item-place").first()).toBeVisible();
    await expect(staff.getByRole("button", { name: /Mark ready|Not ready|Change|Add a place/ })).toHaveCount(0);
    await expect(staff.getByRole("link", { name: "Edit" })).toHaveCount(0);
    await staff.context().close();
  }

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
