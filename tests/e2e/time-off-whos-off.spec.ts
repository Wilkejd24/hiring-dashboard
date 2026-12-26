import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, longDay, weekStart } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { daysWords } from "../../src/time-off/model";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { nav, person, press, settled, sheet, shot, signedIn, toast } from "./time-off-helpers";

/** Epic 24, stories 24.3 and 24.4: Who's off, everyone's time off, and changing, cancelling and adding. Every person is made up. */

const email = (first: string) => `${first}.who.e2e@example.org`;
const today = churchDate(new Date());
/** A Monday at least a week off, with its Friday and the next one's in the same month. */
let monday = addDays(weekStart(today), 7);
while (monday.slice(0, 7) !== addDays(monday, 11).slice(0, 7)) monday = addDays(monday, 7);
const day = (n: number) => addDays(monday, n);
const words = (first: string, last = first) => daysWords({ first, last, part: "all" }, today);
const path = `/time-off?month=${monday.slice(0, 7)}&year=${monday.slice(0, 4)}`;

/** The same page in the dark: checked and pictured, then light again. */
async function dark(page: Page, name: string) {
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoSeriousA11yIssues(page);
  await shot(page, name);
  await page.emulateMedia({ colorScheme: "light" });
}

test("who's off, everyone's time off, and changing, cancelling and adding", async ({ browser }) => {
  test.setTimeout(400_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query("DELETE FROM time_off");
  await pool.query("DELETE FROM time_off_settings");
  // Only these people's days are looked at: anyone left by another spec has none.
  const avery = await person(pool, email("avery"), "Avery Lane", "admin", ["manage", "setup", "manage"]);
  const marlow = await person(pool, email("marlow"), "Marlow Finch", "staff");
  const robin = await person(pool, email("robin"), "Robin Hale", "staff");
  const indra = await person(pool, email("indra"), "Indra Moss", "staff");
  const della = await person(pool, email("della"), "Della Reyes", "staff");
  const tamsin = await person(pool, email("tamsin"), "Tamsin Orr", "staff");
  const jonah = await person(pool, email("jonah"), "Jonah Pike", "staff");
  await pool.query("INSERT INTO time_off_settings (id, approver_id, backup_id) VALUES (1, $1, $2)", [avery, marlow]);
  const give = (who: string, first: string, last = first, state = "yes", note = "") =>
    pool.query(`INSERT INTO time_off (id, person_id, first_day, last_day, note, state, asked_of, answered_by, answered_at, answer_seen_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())`, [
      uuidv7(), who, first, last, note, state, avery, state === "yes" ? avery : null, state === "yes" ? new Date() : null,
    ]);
  await give(della, day(2), day(9));

  // A week with nobody off is one line, with who is next.
  const phone = await signedIn(browser, email("robin"));
  await expect(phone.getByTestId("nobody-off")).toContainText(`Next: Della Reyes, from ${longDay(day(2))}`);
  await shot(phone, "nobody-off-phone");

  await give(tamsin, today, addDays(today, 1));
  await give(marlow, day(4));
  await give(jonah, day(2), day(4));
  await give(robin, day(0), day(4));
  await give(indra, day(7), day(8), "asked", "Seeing my brother");
  await phone.goto("/");
  await settled(phone);
  const section = phone.getByTestId("home-time-off");
  await expect(section.getByTestId("whos-off-row").filter({ hasText: "Tamsin Orr" })).toContainText("Off today");
  await expect(section).toContainText("Della Reyes");
  await expect(section).not.toContainText("Indra Moss");
  await expect(phone.locator("body")).not.toContainText("Seeing my brother");
  await expectNoSeriousA11yIssues(phone);
  await shot(phone, "whos-off-phone");
  const wide = await signedIn(browser, email("robin"), { width: 1280 });
  await dark(phone, "whos-off-phone-dark");
  await settled(wide);
  await expectNoSeriousA11yIssues(wide);
  await shot(wide, "whos-off-laptop");
  await dark(wide, "whos-off-laptop-dark");

  // The approver: the month, then by person.
  const admin = await signedIn(browser, email("avery"), { width: 1280 });
  await admin.getByRole("link", { name: "All time off" }).click();
  await admin.goto(path);
  const month = admin.getByTestId("time-off-month");
  await expect(month).toContainText("Della Reyes");
  await expect(month).toContainText(`More than one off:`);
  for (const name of ["Della Reyes", "Indra Moss", "Jonah Pike", "Marlow Finch", "Robin Hale"]) await expect(admin.getByTestId("time-off-person").filter({ hasText: name })).toBeVisible();
  await expectNoSeriousA11yIssues(admin);
  await shot(admin, "everyone-laptop");
  await dark(admin, "everyone-laptop-dark");
  const pocket = await signedIn(browser, email("avery"));
  await pocket.goto(path);
  await expect(pocket.getByTestId("time-off-month")).toBeVisible();
  await expectNoSeriousA11yIssues(pocket);
  await shot(pocket, "everyone-phone");
  await dark(pocket, "everyone-phone-dark");

  // Adding for someone: it counts as a yes, and they see it on Home.
  const add = admin.getByTestId("add-time-off");
  await admin.getByRole("button", { name: "Add for someone" }).click();
  await add.getByLabel("Who?").selectOption({ label: "Indra Moss" });
  await press(admin, day(3), add);
  await expect(add).toContainText("This counts as a yes. Indra sees it too.");
  await expectNoSeriousA11yIssues(admin);
  await shot(admin, "add-laptop");
  await add.getByRole("button", { name: `Add ${words(day(3))}` }).click();
  await expect(toast(admin)).toHaveText("Added for Indra");
  const theirs = await signedIn(browser, email("indra"));
  await expect(theirs.getByTestId("time-off-answer")).toContainText(`Avery added ${words(day(3))} for you`);
  await shot(theirs, "added-phone");

  // Corrected, then removed, from the person's year.
  const year = admin.getByTestId("person-time-off");
  const open = () => admin.getByTestId("time-off-person").filter({ hasText: "Indra Moss" }).getByRole("button").click();
  await open();
  await expectNoSeriousA11yIssues(admin);
  await shot(admin, "person-year-laptop");
  await year.getByRole("button", { name: /^Change the days/ }).click();
  await press(admin, day(1), add);
  await add.getByRole("button", { name: `Change to ${words(day(1))}` }).click();
  await expect(toast(admin)).toHaveText("Saved");
  await open();
  await year.getByRole("button", { name: /^Remove/ }).click();
  await expect(toast(admin)).toHaveText("Removed");

  // Other days: the old ones stand until the yes.
  await phone.goto("/time-off");
  const mine = phone.getByTestId("own-time-off").first();
  await mine.getByRole("button").click();
  const own = phone.getByTestId("own-time-off-sheet").first();
  await expect(own).toContainText("Avery said yes.");
  await expect(own).toContainText("it comes off Who’s off right away and Avery is told.");
  await expectNoSeriousA11yIssues(phone);
  await shot(phone, "change-or-cancel-phone");
  await own.getByRole("button", { name: "Change the days" }).click();
  await expect(sheet(phone)).toContainText(`Now: ${words(day(0), day(4))}`);
  await expect(sheet(phone).getByRole("button", { name: /^Ask for/ })).toBeDisabled();
  await press(phone, day(7));
  await press(phone, day(11));
  await expect(sheet(phone)).toContainText("Your old days stay until Avery says yes to the new ones.");
  await expectNoSeriousA11yIssues(phone);
  await shot(phone, "change-days-phone");
  await sheet(phone).getByRole("button", { name: `Ask for ${words(day(7), day(11))}` }).click();
  await expect(toast(phone)).toContainText("Sent to Avery");
  await expect(phone.getByTestId("own-time-off")).toHaveCount(2);

  await admin.goto("/");
  const request = admin.getByTestId("time-off-request").filter({ hasText: "Robin Hale asks" });
  await expect(request).toContainText(`Instead of ${words(day(0), day(4))}`);
  await settled(admin);
  await shot(admin, "change-answer-laptop");
  await request.getByRole("button", { name: "Yes" }).click();
  await expect(request).toHaveCount(0);
  await phone.goto("/time-off");
  await expect(phone.getByTestId("own-time-off")).toHaveCount(1);

  // Cancelled: gone at once, and whoever said yes is told until they put it away.
  await phone.getByTestId("own-time-off").getByRole("button").click();
  await phone.getByRole("button", { name: "Cancel this time off" }).click();
  await expect(toast(phone)).toHaveText("Cancelled");
  await expect(phone.getByTestId("own-time-off")).toHaveCount(0);
  await admin.goto("/");
  const cancelled = admin.getByTestId("time-off-cancelled");
  await expect(cancelled).toContainText(`Robin Hale cancelled ${words(day(7), day(11))}`);
  await settled(admin);
  await expectNoSeriousA11yIssues(admin);
  await shot(admin, "cancelled-laptop");
  await cancelled.getByRole("button", { name: /^Got it/ }).click();
  await expect(cancelled).toHaveCount(0);
  await expect(nav(admin).getByRole("link", { name: /^Home/ })).toBeVisible();
  await pool.end();
});
