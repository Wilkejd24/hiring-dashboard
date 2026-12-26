import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, longDayYear, monthDay, weekStart } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { daysWords } from "../../src/time-off/model";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Epic 24, stories 24.1 and 24.2: asking for time off and answering. Every person is made up. Set SHOTS to a folder to keep the pictures. */

const AVERY = "avery.off.e2e@example.org";
const MARLOW = "marlow.off.e2e@example.org";
const ROBIN = "robin.off.e2e@example.org";
const INDRA = "indra.off.e2e@example.org";
const DELLA = "della.off.e2e@example.org";
const SHOTS = process.env.SHOTS;

const emailsTo = async (address: string) =>
  (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; subject: string; text: string })
    .filter((m) => m.to === address);

async function signedIn(browser: Browser, email: string, { width = 390, dark = false } = {}): Promise<Page> {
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

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await settled(page);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${SHOTS}/built-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
}

/** Home arrives in pieces: not looked at until the last placeholder is gone. */
const settled = (page: Page) => expect(page.getByTestId("page-loading")).toHaveCount(0);
const toast = (page: Page) => page.getByTestId("saved-message");
const sheet = (page: Page) => page.getByTestId("ask-time-off");
const nav = (page: Page) => page.getByRole("navigation", { name: (page.viewportSize()?.width ?? 0) < 760 ? "Sections" : "Main" });

/** Presses a day in the open sheet, going on to its month first. */
async function press(page: Page, day: string) {
  const button = sheet(page).locator(`[data-day="${day}"]`);
  for (let i = 0; i < 3 && (await button.count()) === 0; i++) await sheet(page).getByRole("button", { name: "Month after" }).click();
  await button.click();
}

const today = churchDate(new Date());
/** A week that lies in one month, two weeks off or a little more. */
let monday = addDays(weekStart(today), 14);
while (monday.slice(0, 7) !== addDays(monday, 6).slice(0, 7)) monday = addDays(monday, 7);
const friday = dayInWeek(monday, 5);
const wednesday = dayInWeek(monday, 3);
const week = daysWords({ first: monday, last: friday, part: "all" }, today);

test("asking for time off, and the answers", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query("DELETE FROM time_off");
  await pool.query("DELETE FROM time_off_settings");
  const person = async (email: string, name: string, role: string, levels: [string, string, string]) => {
    const id = uuidv7();
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level, receipts_level, communications_level) VALUES ($1, $2, $3, true, $4, true, $5, $6, $7)`,
      [id, name, email, role, ...levels],
    );
    await pool.query(`INSERT INTO getting_started (user_id, item, state) VALUES ($1, 'card', 'done')`, [id]);
    return id;
  };
  const avery = await person(AVERY, "Avery Lane", "admin", ["manage", "setup", "manage"]);
  await person(MARLOW, "Marlow Finch", "staff", ["off", "own", "view"]);
  await person(ROBIN, "Robin Hale", "staff", ["off", "own", "view"]);
  await person(INDRA, "Indra Moss", "staff", ["off", "own", "view"]);
  const della = await person(DELLA, "Della Reyes", "staff", ["off", "own", "view"]);

  // Nothing of it for staff until an admin has chosen.
  const robin = await signedIn(browser, ROBIN);
  await expect(robin.getByRole("button", { name: "Ask for time off" })).toHaveCount(0);
  expect((await robin.goto("/time-off"))?.status()).toBe(404);

  const admin = await signedIn(browser, AVERY, { width: 1280 });
  await admin.goto("/settings/time-off");
  await admin.getByLabel("Who approves time off").selectOption({ label: "Avery Lane" });
  await admin.getByLabel("Backup").selectOption({ label: "Avery Lane" });
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Choose someone else as the backup.")).toBeVisible();
  await admin.getByLabel("Backup").selectOption({ label: "Marlow Finch" });
  await expectNoSeriousA11yIssues(admin);
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(toast(admin)).toHaveText("Saved");
  await shot(admin, "settings-laptop");
  await pool.query(`INSERT INTO time_off (id, person_id, first_day, last_day, state, answered_by, answered_at) VALUES ($1, $2, $3, $4, 'yes', $5, now())`, [uuidv7(), della, wednesday, friday, avery]);

  // Asking: one press is a day, two are a stretch; the sheet asks before it loses them.
  await robin.goto("/");
  await robin.getByRole("button", { name: "Ask for time off" }).click();
  await expect(sheet(robin)).toContainText("Only Avery sees it, or Marlow while Avery is off.");
  await expect(sheet(robin).getByRole("button", { name: "Choose your days" })).toBeDisabled();
  await press(robin, monday);
  await sheet(robin).getByRole("button", { name: "Morning" }).click();
  await expect(sheet(robin).getByRole("button", { name: `Ask for Monday, ${monthDay(monday)}` })).toContainText(", morning");
  await press(robin, friday);
  await expect(sheet(robin).getByRole("button", { name: "Morning" })).toHaveCount(0);
  await expect(sheet(robin).getByTestId("also-off")).toContainText("Della Reyes");
  await expect(sheet(robin).getByRole("button", { name: `${longDayYear(wednesday)}, Della Reyes off` })).toHaveAttribute("aria-pressed", "true");
  let asked = 0;
  robin.once("dialog", (d) => (asked++, void d.dismiss()));
  await robin.keyboard.press("Escape");
  await expect.poll(() => asked).toBe(1);
  await expect(sheet(robin)).toBeVisible();
  await sheet(robin).getByLabel(/^Note/).fill("My sister is visiting");
  await expectNoSeriousA11yIssues(robin);
  await shot(robin, "ask-phone");
  await sheet(robin).getByRole("button", { name: `Ask for ${week}` }).click();
  await expect(toast(robin)).toContainText("Sent to Avery");
  await expect(robin.getByTestId("home-own-time-off")).toContainText("Waiting for Avery");
  await shot(robin, "asked-phone");
  await toast(robin).getByRole("button", { name: "Undo" }).click();
  await expect(toast(robin)).toHaveText("Taken back");
  await expect(robin.getByTestId("home-own-time-off")).toHaveCount(0);

  // Again, and changed on one's own page.
  await robin.getByRole("button", { name: "Ask for time off" }).click();
  await press(robin, monday);
  await sheet(robin).getByRole("button", { name: /^Ask for Monday/ }).click();
  await expect(toast(robin)).toContainText("Sent to Avery");
  await robin.getByRole("link", { name: "My time off" }).click();
  await robin.getByTestId("own-time-off").getByRole("button").click();
  await robin.getByRole("button", { name: "Change the days" }).click();
  await press(robin, monday);
  await press(robin, friday);
  await sheet(robin).getByLabel(/^Note/).fill("My sister is visiting");
  await sheet(robin).getByRole("button", { name: `Change to ${week}` }).click();
  await expect(toast(robin)).toHaveText("Saved");
  await expect(robin.getByTestId("own-time-off")).toContainText("Fri, ");
  await expectNoSeriousA11yIssues(robin);
  await shot(robin, "my-time-off-phone");

  // The approver, on a phone: who else is off, the number on Home, Yes and Undo.
  const phone = await signedIn(browser, AVERY);
  const request = phone.getByTestId("time-off-request");
  await expect(request).toContainText(`Robin Hale asks for ${week}`);
  await expect(request).toContainText("My sister is visiting");
  await expect(request).toContainText("Della is off, Wednesday to Friday");
  await expect(nav(phone).getByRole("link", { name: "Home, 1 waiting" })).toBeVisible();
  await settled(phone);
  await expectNoSeriousA11yIssues(phone);
  await shot(phone, "answer-phone");
  await request.getByRole("button", { name: "Yes" }).click();
  await expect(toast(phone)).toContainText("Robin has your yes");
  await expect(request).toHaveCount(0);
  await expect(nav(phone).getByRole("link", { name: "Home", exact: true })).toBeVisible();
  await toast(phone).getByRole("button", { name: "Undo" }).click();
  await expect(request).toHaveCount(1);
  await request.getByRole("button", { name: "Yes" }).click();
  await expect(request).toHaveCount(0);
  await robin.goto("/");
  const answer = robin.getByTestId("time-off-answer");
  await expect(answer).toContainText(`Yes to ${week}`);
  await shot(robin, "yes-phone");
  await answer.getByRole("button", { name: /^Got it/ }).click();
  await expect(answer).toHaveCount(0);
  await expect(robin.getByTestId("home-own-time-off")).toContainText("Yes from Avery");

  // A no, with its line, and asking for other days from it.
  const indra = await signedIn(browser, INDRA, { dark: true });
  await indra.getByRole("button", { name: "Ask for time off" }).click();
  await press(indra, wednesday);
  await shot(indra, "ask-phone-dark");
  await expectNoSeriousA11yIssues(indra);
  await sheet(indra).getByRole("button", { name: /^Ask for Wednesday/ }).click();
  await expect(toast(indra)).toContainText("Sent to Avery");
  await admin.goto("/");
  const second = admin.getByTestId("time-off-request");
  await expect(second).toContainText("2 others are off, Wednesday");
  await shot(admin, "answer-laptop");
  await second.getByRole("button", { name: "No to Indra Moss" }).click();
  await second.getByRole("button", { name: "Send the no" }).click();
  await expect(second).toContainText("Say why");
  await second.getByLabel(/^Why not/).fill("Two of us are out that day. Could you take the Monday after?");
  await shot(admin, "no-laptop");
  await second.getByRole("button", { name: "Send the no" }).click();
  await expect(toast(admin)).toHaveText("Sent to Indra");
  await indra.goto("/");
  await expect(indra.getByTestId("time-off-answer")).toContainText("Could you take the Monday after?");
  await settled(indra);
  await expectNoSeriousA11yIssues(indra);
  await shot(indra, "no-phone-dark");
  await indra.getByRole("button", { name: "Ask for other days" }).click();
  await expect(sheet(indra)).toBeVisible();
  await indra.keyboard.press("Escape");
  await expect(sheet(indra)).toBeHidden();
  await expect(indra.getByTestId("time-off-answer")).toBeVisible();
  await indra.getByRole("button", { name: "Ask for other days" }).click();
  await press(indra, addDays(monday, 7));
  await sheet(indra).getByRole("button", { name: /^Ask for Monday/ }).click();
  await expect(toast(indra)).toContainText("Sent to Avery");
  await expect(indra.getByTestId("time-off-answer")).toHaveCount(0);

  // The backup, with no part in hiring, answers the approver's own. The message outlives the row.
  await admin.goto("/");
  await admin.getByRole("button", { name: "Ask for time off" }).click();
  await expect(sheet(admin)).toContainText("Only Marlow sees it.");
  await press(admin, addDays(monday, 8));
  await sheet(admin).getByRole("button", { name: /^Ask for Tuesday/ }).click();
  await expect(toast(admin)).toContainText("Sent to Marlow");
  const marlow = await signedIn(browser, MARLOW, { dark: true });
  await expect(marlow.getByTestId("time-off-request")).toHaveCount(1);
  await settled(marlow);
  await expectNoSeriousA11yIssues(marlow);
  await marlow.getByTestId("time-off-request").getByRole("button", { name: "Yes" }).click();
  await expect(toast(marlow).getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(marlow.getByTestId("time-off-request")).toHaveCount(0);
  await expect(toast(marlow).getByRole("button", { name: "Undo" })).toBeVisible();
  // So does a plain one, both ways.
  await toast(marlow).getByRole("button", { name: "Undo" }).click();
  await expect(toast(marlow)).toHaveText("Undone. The request is waiting again.");
  const last = marlow.getByTestId("time-off-request");
  await expect(last).toHaveCount(1);
  await last.getByRole("button", { name: "No to Avery Lane" }).click();
  // Changed meanwhile: said, and Reload shows it as it is now, with what was written kept.
  const [held] = (await pool.query(`UPDATE time_off SET updated_at = updated_at + interval '1 second' WHERE state = 'asked' AND person_id = $1 RETURNING id`, [avery])).rows;
  expect(held).toBeTruthy();
  await last.getByLabel(/^Why not/).fill("Two of us are out that day.");
  await last.getByRole("button", { name: "Send the no" }).click();
  await last.getByRole("button", { name: "Reload" }).click();
  await expect(last.getByRole("alert")).toHaveCount(0);
  await expect(last.getByLabel(/^Why not/)).toHaveValue("Two of us are out that day.");
  await expect(async () => {
    await last.getByRole("button", { name: "Send the no" }).click();
    await expect(toast(marlow)).toHaveText("Sent to Avery", { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(last).toHaveCount(0);

  // Robin: one answer email for the yes said twice. None holds the days or the note.
  const about = async (to: string) => (await emailsTo(to)).filter((m) => /time off/i.test(m.subject));
  await expect.poll(async () => (await about(ROBIN)).length).toBe(1);
  for (const to of [ROBIN, AVERY, INDRA, MARLOW]) expect(JSON.stringify(await about(to))).not.toMatch(new RegExp(`sister|Two of us|${monthDay(monday)}|${monthDay(wednesday)}`));
  await pool.end();
});
