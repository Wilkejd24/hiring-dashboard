import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { emailsTo } from "./outbox";

/**
 * Story 22.14: the design questions. The monthly calendar template from the form to its brief, on a phone and a computer,
 * and a change with a link, which shows once on the form, the request and the brief. Made-up people.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "morgan.questions.e2e@example.org";
const STAFF = "ellis.questions.e2e@example.org";
const SHOTS = process.env.SHOTS;

async function signedIn(browser: Browser, email: string, phone: boolean): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1240, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone });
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

/** Buttons fade between their colors; what is read or drawn halfway is neither light nor dark. */
const mode = async (page: Page, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
};
/** Light and dark, and nothing off the side. */
const sound = async (page: Page) => {
  await expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yIssues(page);
  await mode(page, "dark");
  await expectNoSeriousA11yIssues(page);
  await mode(page, "light");
};
/** The whole page in one tall window, so the menu stays at its foot. */
const shot = async (page: Page, name: string, colorScheme: "light" | "dark" = "light") => {
  if (!SHOTS) return;
  const before = page.viewportSize()!;
  const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 160);
  await page.setViewportSize({ width: before.width, height: Math.ceil(height) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await mode(page, colorScheme);
  await page.screenshot({ path: `${SHOTS}/built-${name}.jpg`, type: "jpeg", quality: 82, animations: "disabled" });
  await mode(page, "light");
  await page.setViewportSize(before);
};

const clear = async (pool: Pool) => {
  for (const table of ["communication_attachment", "communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const check = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true }).check();
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true }).check();

/** The drawing's calendar template. */
async function fillCalendar(page: Page) {
  await page.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await page.getByLabel("What is it for?").fill("Monthly printed calendar");
  await radio(page, "Not an event");
  await page.getByLabel("Who is it for?").fill("Everyone on Sunday");
  await check(page, "Design something");
  const design = page.getByTestId("need-design");
  await expect(design.getByTestId("how-early")).toHaveCount(0);
  await check(page, "Calendar or schedule");
  await expect(page.getByRole("radio", { name: "New", exact: true })).toBeChecked();
  await page.getByLabel(/What exact words must be on it/).fill("Kept while it is hidden");
  await radio(page, "A template we fill in ourselves");
  await expect(page.getByLabel(/What exact words must be on it/)).toHaveCount(0);
  await radio(page, "New");
  await expect(page.getByLabel(/What exact words must be on it/)).toHaveValue("Kept while it is hidden");
  await radio(page, "A template we fill in ourselves");
  await radio(page, "Canva");
  await page.getByLabel(/Who will fill it in/).fill("Office");
  await check(page, "Another size");
  await page.getByLabel(/Which other size/).fill("Letter, both sides");
  await page.getByLabel(/What changes each time/).fill("Every month: the name of the month, the dates and the events. Our name, address and service times stay.");
  await page.getByLabel(/Tell us about it/).fill("People take it home on Sunday and put it on the fridge. It should be easy to read, and make them want to come to something.");
  // "You choose" stands alone.
  await check(page, "Warm");
  await check(page, "You choose");
  await expect(page.getByRole("checkbox", { name: "Warm", exact: true })).not.toBeChecked();
  await check(page, "Warm");
  await expect(page.getByRole("checkbox", { name: "You choose" })).not.toBeChecked();
  await check(page, "Simple");
  await page.getByTestId("pick-inspiration").setInputFiles({ name: "calendar-now.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByTestId("spot-inspiration").getByLabel(/What do you like about it\?/).fill("The big squares. The rest feels crowded.");
  await page.getByLabel(/When do you need it/).fill(addDays(churchDate(new Date()), 25));
  await page.getByLabel(/Why that day/).fill("We print the next month that week");
  for (const [question, answer] of [[/Are the words final/, "Yes"], [/find photos/, "No"]] as const) await page.getByRole("group", { name: question }).getByRole("radio", { name: answer, exact: true }).check();
  await expect(design.getByTestId("how-early")).toContainText("ready by");
}

test("a calendar template to its brief, and a change to one we have", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Morgan Hale", true],
    [STAFF, "Ellis Ward", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, $4, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  const leadId = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [LEAD])).rows[0]!.id;
  const desk = await signedIn(browser, LEAD, false);
  const phone = await signedIn(browser, STAFF, true);

  await fillCalendar(desk);
  await sound(desk);
  await shot(desk, "form-computer");

  await fillCalendar(phone);
  // The boxes grow with what was typed, so none of it is out of sight.
  for (const box of [/What changes each time/, /Tell us about it/]) {
    expect(await phone.getByLabel(box).evaluate((t) => t.scrollHeight <= t.clientHeight)).toBe(true);
  }
  await sound(phone);
  await shot(phone, "form-phone");
  await shot(phone, "form-phone-dark", "dark");
  await phone.getByRole("button", { name: "Send request" }).click();
  await expect(phone).toHaveURL(/requests\?sent=1/, { timeout: 20_000 });

  // Given to the lead to brief, as a yes would.
  const accept = async (what: string) => {
    const { rows } = await pool.query<{ id: string; due: string }>(`UPDATE communication_request SET state = 'accepted', handled_by = $1 WHERE what = $2 RETURNING id, answers->'text'->>'designBy' AS due`, [leadId, what]);
    await pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id, due_on) VALUES ($1, $2, 'design', $3, $4)`, [uuidv7(), rows[0]!.id, leadId, rows[0]!.due]);
    await desk.goto(`/communications/requests/${rows[0]!.id}`, { waitUntil: "networkidle" });
  };
  await accept("Monthly printed calendar");
  const brief = desk.getByTestId("design-card").getByTestId("brief-rows");
  await expect(brief).toContainText("Make: Calendar or schedule");
  await expect(brief).toContainText("We need one we can edit in Canva, not only a finished file.");
  await expect(brief).toContainText("Who fills it in: Office");
  await expect(brief).toContainText("What changes, and what stays: Every month");
  await expect(desk.getByTestId("told")).toContainText("A template we fill in ourselves");
  await sound(desk);
  if (SHOTS) await desk.getByTestId("design-card").screenshot({ path: `${SHOTS}/built-brief.jpg`, type: "jpeg", quality: 85, animations: "disabled" });

  // A change: the one there is now is asked for in the design part, once, and loses nothing on the way.
  await phone.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await phone.getByLabel("What is it for?").fill("Last year's flyer");
  await radio(phone, "Not an event");
  await phone.getByLabel("Who is it for?").fill("Neighbors");
  await check(phone, "Design something");
  await check(phone, "Flyer, poster or card");
  const spot = phone.getByTestId("spot-extra");
  await spot.getByRole("button", { name: "Paste a link" }).click();
  await spot.getByLabel("The link").fill("example.org/last-years-flyer");
  await radio(phone, "A change to one we have");
  const design = phone.getByTestId("need-design");
  await expect(design.getByRole("group", { name: "Where is the one we have?" })).toBeVisible();
  // An address typed before the spot moved is still there to add.
  await expect(spot.getByLabel("The link")).toHaveValue("example.org/last-years-flyer");
  await spot.getByRole("button", { name: "Add link" }).click();
  await radio(phone, "New");
  await expect(spot.getByTestId("draft")).toHaveCount(1);
  await radio(phone, "A change to one we have");
  await expect(spot).toHaveCount(1);
  await expect(design.getByTestId("spot-extra").getByTestId("draft")).toHaveCount(1);
  await expect(phone.getByRole("heading", { name: /Additional attachments/ })).toHaveCount(0);
  await phone.getByLabel(/What should change/).fill("The date is June 14. Take off the second phone number.");
  for (const [question, answer] of [[/Are the words final/, "Yes"], [/find photos/, "No"]] as const) await phone.getByRole("group", { name: question }).getByRole("radio", { name: answer, exact: true }).check();
  await phone.getByLabel(/When do you need it/).fill(addDays(churchDate(new Date()), 30));
  await sound(phone);
  await phone.getByRole("button", { name: "Send request" }).click();
  await expect(phone).toHaveURL(/requests\?sent=1/, { timeout: 20_000 });
  await accept("Last year's flyer");
  await expect(desk.getByTestId("list-extra").getByTestId("attachment")).toHaveCount(1);
  await expect(brief).toContainText("What should change: The date is June 14.");
  expect((await brief.innerText()).match(/last-years-flyer/g)).toHaveLength(1);
  await sound(desk);

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
