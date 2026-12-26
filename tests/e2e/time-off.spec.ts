import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, longDayYear, monthDay, weekStart } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { daysWords } from "../../data/time-off/model";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { emailsTo, nav, person, press, settled, sheet, shot, signedIn, toast } from "./time-off-helpers";

/** Epic 24, stories 24.1, 24.2 and 24.5: asking for time off and answering. Every person is made up. */

const AVERY = "avery.off.e2e@example.org";
const MARLOW = "marlow.off.e2e@example.org";
const ROBIN = "robin.off.e2e@example.org";
const INDRA = "indra.off.e2e@example.org";
const DELLA = "della.off.e2e@example.org";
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
  const avery = await person(pool, AVERY, "Avery Lane", "admin", ["manage", "setup", "manage"]);
  await person(pool, MARLOW, "Marlow Finch", "staff");
  await person(pool, ROBIN, "Robin Hale", "staff");
  const indraId = await person(pool, INDRA, "Indra Moss", "staff");
  const della = await person(pool, DELLA, "Della Reyes", "staff");

  // Nothing of it for staff until an admin has chosen.
  const robin = await signedIn(browser, ROBIN);
  await expect(robin.getByRole("button", { name: "Ask for time off" })).toHaveCount(0);
  expect((await robin.goto("/time-off"))?.status()).toBe(404);

  const admin = await signedIn(browser, AVERY, { width: 1280 });
  await admin.goto("/settings/time-off");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Choose who approves.")).toBeVisible();
  await admin.getByLabel("Who approves time off").selectOption({ label: "Avery Lane" });
  await expect(admin.getByLabel("Backup")).toHaveCount(0);
  await expectNoSeriousA11yIssues(admin);
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(toast(admin)).toHaveText("Saved");
  await shot(admin, "settings-laptop");
  await pool.query(`INSERT INTO time_off (id, person_id, first_day, last_day, state, answered_by, answered_at) VALUES ($1, $2, $3, $4, 'yes', $5, now())`, [uuidv7(), della, wednesday, friday, avery]);

  // Asking: one press is a day, two are a stretch; the sheet asks before it loses them.
  await robin.goto("/");
  await robin.getByRole("button", { name: "Ask for time off" }).click();
  await expect(sheet(robin)).toContainText("Only Avery sees it.");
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

  // A request changed meanwhile: said, and Reload shows it as it is now, with what was written kept.
  await admin.goto("/");
  const last = admin.getByTestId("time-off-request");
  await expect(last).toHaveCount(1);
  // A plain yes and its Undo first. The message outlives the row.
  await last.getByRole("button", { name: "Yes" }).click();
  await expect(last).toHaveCount(0);
  await toast(admin).getByRole("button", { name: "Undo" }).click();
  await expect(toast(admin)).toHaveText("Undone. The request is waiting again.");
  await expect(last).toHaveCount(1);
  await last.getByRole("button", { name: "No to Indra Moss" }).click();
  const [held] = (await pool.query(`UPDATE time_off SET updated_at = updated_at + interval '1 second' WHERE state = 'asked' AND person_id = $1 RETURNING id`, [indraId])).rows;
  expect(held).toBeTruthy();
  await last.getByLabel(/^Why not/).fill("Two of us are out that day.");
  await last.getByRole("button", { name: "Send the no" }).click();
  await last.getByRole("button", { name: "Reload" }).click();
  await expect(last.getByRole("alert")).toHaveCount(0);
  await expect(last.getByLabel(/^Why not/)).toHaveValue("Two of us are out that day.");
  await expect(async () => {
    await last.getByRole("button", { name: "Send the no" }).click();
    await expect(toast(admin)).toHaveText("Sent to Indra", { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(last).toHaveCount(0);

  // The approver's own count as a yes at once: no note, nothing to answer, nobody emailed.
  // Only theirs and Marlow's are counted: the answer to Indra above may still be on its way.
  const sent = async () => (await Promise.all([AVERY, MARLOW].map(emailsTo))).flat().filter((m) => /time off/i.test(m.subject)).length;
  const before = await sent();
  // Their phone again.
  const own = phone;
  await own.goto("/");
  await own.getByRole("button", { name: "Add my time off" }).click();
  await expect(sheet(own).getByLabel(/^Note/)).toHaveCount(0);
  await press(own, addDays(monday, 1));
  await expect(sheet(own).getByRole("button", { name: /^Add Tuesday/ })).toBeVisible();
  await expectNoSeriousA11yIssues(own);
  await shot(own, "own-sheet-phone");
  await sheet(own).getByRole("button", { name: /^Add Tuesday/ }).click();
  await expect(toast(own)).toHaveText("Added");
  const mine = own.getByTestId("home-own-time-off");
  // Home shows the next four weeks: a day further off is on their own page.
  if (addDays(monday, 1) <= addDays(today, 28)) {
    await expect(mine).toContainText("You’re off Tuesday");
    await expect(mine).toContainText("Yes");
    await expect(mine).not.toContainText("from");
    await shot(own, "own-row-phone");
  }
  await expect(own.getByTestId("time-off-request")).toHaveCount(0);
  const marlow = await signedIn(browser, MARLOW, { dark: true });
  await expect(marlow.getByTestId("time-off-request")).toHaveCount(0);
  expect(await sent()).toBe(before);

  // Robin: one answer email for the yes said twice. None holds the days or the note.
  const about = async (to: string) => (await emailsTo(to)).filter((m) => /time off/i.test(m.subject));
  await expect.poll(async () => (await about(ROBIN)).length).toBe(1);
  for (const to of [ROBIN, AVERY, INDRA, MARLOW]) expect(JSON.stringify(await about(to))).not.toMatch(new RegExp(`sister|Two of us|${monthDay(monday)}|${monthDay(wednesday)}`));
  await pool.end();
});
