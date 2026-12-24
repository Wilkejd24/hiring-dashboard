import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { recordHireDialog, startDateIn } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";
import { openTab } from "./profile-tabs";

/**
 * Epic 8 story 8.1 (E08-REQ-01..09): the Hired step asks for a start date, offers "Close this role" (the role's own
 * Filled close-out) and shows "Hired · starts …"; the start date can be changed with a reason. Synthetic people only.
 * Later stories of the epic add their checks to this file.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "olive.onboard.hm@example.org";

type Captured = { to: string; subject: string; text: string };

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

async function newOpenRole(page: Page, title: string) {
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(title);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  return roleUrl;
}

async function addCandidate(page: Page, roleUrl: string, name: string, email: string) {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

test("Hired asks for a start date; Close this role hands off to the Filled close-out; the date can be moved", async ({ browser }) => {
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
    [uuidv7(), "Olive Onboard", HM_EMAIL],
  );

  try {
    const hm = await (await browser.newContext()).newPage();
    await signIn(hm, HM_EMAIL);
    const roleA = await newOpenRole(hm, "Onboarding role A");
    const roleB = await newOpenRole(hm, "Onboarding role B");

    // E08-REQ-01, 02, 05, 08: the start date is required; "Close this role" unticked leaves the role Open.
    const unaUrl = await addCandidate(hm, roleA, "Una Newhire", "una.newhire.e2e@example.org");
    await hm.getByRole("button", { name: "Move ▾" }).click();
    await hm.getByRole("menuitem", { name: "Record hire…", exact: true }).click();
    const dialog = hm.getByTestId("hired-dialog");
    await expect(dialog.getByRole("heading", { name: "Record hire: Una Newhire" })).toBeVisible();
    await dialog.getByLabel("Reason", { exact: true }).fill("Consistory vote");
    await expect(dialog.getByRole("button", { name: "Record hire", exact: true })).toBeDisabled();
    await expect(dialog.getByLabel("Close this role")).toBeChecked();
    await dialog.getByLabel("Close this role").uncheck();
    const start = startDateIn(14);
    await dialog.getByLabel("Start date").fill(start);
    await dialog.getByRole("button", { name: "Record hire", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(hm.getByTestId("profile-outcome")).toContainText(/^Hired · starts /);
    await hm.goto(roleA);
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

    // E08-REQ-07, 09: ⋯ More → Change start date, with a reason; the header and the Activity tab follow.
    await hm.goto(unaUrl);
    const first = (await hm.getByTestId("profile-outcome").textContent())!;
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await hm.getByRole("menuitem", { name: "Change start date…" }).click();
    const change = hm.locator("[data-testid=start-date-dialog][open]");
    await expect(change.getByRole("button", { name: "Save" })).toBeDisabled();
    await change.getByLabel("New start date").fill(startDateIn(21));
    await change.getByLabel("Reason", { exact: true }).fill("Needs a week to move");
    await change.getByRole("button", { name: "Save" }).click();
    await expect(hm.locator("[data-testid=start-date-dialog][open]")).toHaveCount(0);
    await expect(hm.getByTestId("profile-outcome")).not.toHaveText(first);
    await expect(hm.getByTestId("profile-outcome")).toContainText(/^Hired · starts /);
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("activity")).toContainText("moved the start date");

    // E08-REQ-04: ticked, the Filled close-out opens after the hire; cancelling it leaves the candidate Hired and the role Open.
    const ulaUrl = await addCandidate(hm, roleA, "Ula Cancelclose", "ula.cancelclose.e2e@example.org");
    await recordHireDialog(hm, { closeRole: true });
    const closeOut = hm.getByTestId("status-dialog");
    await expect(closeOut.getByRole("heading", { name: /^Mark .* filled$/ })).toBeVisible();
    await expect(closeOut.getByLabel(/How many documents were emailed/)).toBeVisible();
    await closeOut.getByRole("button", { name: "Cancel" }).click();
    await expect(closeOut).toBeHidden();
    await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
    await hm.goto(roleA);
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
    await hm.goto(ulaUrl);

    // E08-REQ-04: finishing the close-out fills the role and declines the other open applications with its one reason.
    await addCandidate(hm, roleB, "Wes Otheropen", "wes.otheropen.e2e@example.org");
    await addCandidate(hm, roleB, "Vic Closing", "vic.closing.e2e@example.org");
    await recordHireDialog(hm, { closeRole: true });
    const fill = hm.getByTestId("status-dialog");
    await expect(fill.getByTestId("close-out-count")).toContainText("1 open application will be declined");
    await fill.getByLabel(/Reason for declining/).fill("Position filled. Thank you for your interest.");
    await fill.getByLabel(/How many documents were emailed/).fill("0");
    await fill.getByRole("button", { name: "Mark filled" }).click();
    await expect(fill).toBeHidden();
    await hm.goto(roleB);
    await expect(hm.getByTestId("role-status").first()).toHaveText("Filled");

    // E08-REQ-56: a Filled role's Hired application still keeps its start date and can change it.
    await hm.getByRole("link", { name: "Vic Closing" }).first().click();
    await expect(hm.getByTestId("profile-outcome")).toContainText(/^Hired · starts /);
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await expect(hm.getByRole("menuitem", { name: "Change start date…" })).toBeVisible();
    await hm.keyboard.press("Escape");
  } finally {
    await pool.end();
  }
});

test("the Hired dialog fits an iPhone-sized screen", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await signIn(page, HM_EMAIL);
  const roleUrl = await newOpenRole(page, "Onboarding role phone");
  await addCandidate(page, roleUrl, "Pia Phone", "pia.phone.e2e@example.org");
  await page.getByRole("button", { name: "Move ▾" }).click();
  await page.getByRole("menuitem", { name: "Record hire…", exact: true }).click();
  const dialog = page.getByTestId("hired-dialog");
  await expect(dialog.getByLabel("Start date")).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect((await dialog.getByLabel("Start date").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await context.close();
});

test("Start onboarding from the starter template, skip a task with a reason, finish the rest due by the start and see Ready", async ({ browser }) => {
  test.setTimeout(240_000);
  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  const roleUrl = await newOpenRole(hm, "Onboarding role C");
  await addCandidate(hm, roleUrl, "Ned Newstaff", "ned.newstaff.e2e@example.org");
  await recordHireDialog(hm, { closeRole: false });
  await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();

  // E08-REQ-22, 23: the starter template copies nine tasks here (the minors-only one is left out).
  await expect(hm.getByTestId("onboarding-start")).toContainText("Starts ");
  const section = await openOnboarding(hm);
  await section.getByRole("button", { name: "Start onboarding…" }).click();
  const start = hm.locator("[data-testid=onboarding-start-dialog][open]");
  await expect(start.getByLabel("Template")).toHaveValue(/.+/);
  await start.getByRole("button", { name: "Start onboarding" }).click();
  await expect(section.getByTestId("onboarding-task")).toHaveCount(9);
  await expect(section.getByTestId("new-hire-bar")).toHaveAttribute("aria-label", "0 of 9 tasks done");

  // Story 8.7 (E08-REQ-47, 48): Today lists this onboarding, with its tasks due this week and the start date.
  await hm.goto("/today");
  const homeRow = hm.getByTestId("today-row").filter({ hasText: "Ned Newstaff" });
  await expect(homeRow).toContainText("onboarding task for Ned Newstaff");
  await expect(homeRow).toContainText("starts");
  await expect(homeRow).toContainText(/tasks? due this week/);
  await homeRow.getByRole("link", { name: "Open onboarding" }).click();
  await expect(section).toBeVisible();

  // E08-REQ-25: skip one with a reason; it stays on the list as Skipped.
  const first = section.getByTestId("onboarding-task").filter({ hasText: "Send the welcome" });
  await first.getByRole("button", { name: /^More for/ }).click();
  await hm.getByRole("menuitem", { name: "Skip…" }).click();
  const skip = hm.locator("[data-testid=onboarding-skip-dialog][open]");
  await expect(skip.getByRole("button", { name: "Skip task" })).toBeDisabled();
  await skip.getByLabel("Reason").fill("Sent by phone");
  await skip.getByRole("button", { name: "Skip task" }).click();
  await expect(first).toHaveAttribute("data-state", "skipped");
  await expect(first).toContainText("Sent by phone");

  // E08-REQ-27, 29: tick everything else due by the start date; a New hire task is ticked for them with a note.
  const open = section.locator('[data-testid=onboarding-task][data-state=open]').filter({ hasNotText: /\d0-day check-in/ });
  let forThem = 0;
  for (let guard = 0; guard < 8 && (await open.count()) > 0; guard++) {
    // The list re-sorts after each tick, so the row under `open.first()` can change between reading
    // and clicking. Do not guess from the label which dialog follows: click, then see what happened.
    const before = await open.count();
    await open.first().getByTestId("onboarding-done").click();
    const paper = hm.locator("[data-testid=onboarding-paper-dialog][open]");
    await expect.poll(async () => (await paper.count()) > 0 || (await open.count()) < before).toBe(true);
    if ((await paper.count()) > 0) {
      forThem++;
      await paper.getByLabel("Why are you marking it done for them?").fill("Done on paper");
      await paper.getByRole("button", { name: "Mark done" }).click();
      await expect(paper).toHaveCount(0);
    }
    await expect.poll(() => open.count()).toBeLessThan(before);
  }
  await expect(open).toHaveCount(0);
  expect(forThem).toBeGreaterThan(0);
  await expect(section.getByTestId("new-hire-bar")).toHaveAttribute("aria-label", "5 of 8 tasks done");

  // E08-REQ-30: cancel keeps the tasks.
  await section.getByTestId("new-hire-head").getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitem", { name: "Cancel onboarding…" }).click();
  const cancel = hm.locator("[data-testid=onboarding-cancel-dialog][open]");
  await cancel.getByLabel("Reason").fill("Took another job");
  await cancel.getByRole("button", { name: "Cancel onboarding" }).click();
  await expect(section.getByTestId("onboarding-cancelled")).toContainText("Took another job");
  await expect(section.getByTestId("onboarding-task")).toHaveCount(9);
});

test("Welcome details, Send welcome, and the new hire reads the welcome page on an iPhone-sized screen", async ({ browser }) => {
  test.setTimeout(240_000);
  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  const roleUrl = await newOpenRole(hm, "Onboarding role D");
  const email = "wanda.welcome.e2e@example.org";
  const profile = await addCandidate(hm, roleUrl, "Wanda Welcome", email);
  await recordHireDialog(hm, { closeRole: false });
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();

  // Start onboarding first, so the new hire's own tasks are on the welcome page (story 8.6 lists them).
  const section = await openOnboarding(hm);
  const person = hm.url();
  await section.getByRole("button", { name: "Start onboarding…" }).click();
  await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click();
  await expect(section.getByTestId("onboarding-task").first()).toBeVisible();

  // E08-REQ-33: the welcome details.
  const editor = hm.getByTestId("welcome-editor");
  await expect(editor.getByTestId("welcome-summary")).toHaveText("No welcome details yet.");
  await editor.getByRole("button", { name: "Welcome details…" }).click();
  const details = hm.locator("[data-testid=welcome-dialog][open]");
  await details.getByLabel("Arrival time").fill("08:30");
  await details.getByLabel("Place").fill("Fellowship hall, north door");
  await details.getByLabel("Who to ask for").selectOption({ label: "Olive Onboard" });
  await details.getByLabel("What to bring").fill("A photo ID and a voided check");
  await details.getByRole("button", { name: "Add an item" }).click();
  await details.getByLabel("Time 1").fill("09:00");
  await details.getByLabel("What happens 1").fill("Coffee and a tour");
  // Story 20.1: the note, who it is from, the buddy and the supervisor.
  await details.getByLabel("Buddy").selectOption({ label: "Olive Onboard" });
  await details.getByLabel("Supervisor").selectOption({ label: "Olive Onboard" });
  await details.getByLabel("A note for them").fill("We're so glad it's you.");
  await details.getByLabel("The note is from").selectOption({ label: "Olive Onboard" });
  await details.getByRole("button", { name: "Save" }).click();
  await expect(editor.getByTestId("welcome-summary")).toContainText("Arrive 8:30 AM");

  // Story 20.1: Good to know, in Settings, and "See their page" before anything is sent.
  await hm.goto("/settings/onboarding/good-to-know");
  const know = hm.getByTestId("good-to-know");
  await know.getByRole("button", { name: "Add a question" }).click();
  await know.getByLabel("Question 1").fill("Where to park and which door");
  await know.getByLabel("Answer 1").fill("The east lot, by the east entrance.");
  await know.getByRole("button", { name: "Save Good to know" }).click();
  await expect(hm.getByText("Good to know saved")).toBeVisible();
  await hm.goto(person);
  await section.getByRole("link", { name: "See Wanda's page" }).click();
  await expect(hm.getByTestId("preview-banner")).toContainText("hasn't been sent yet");
  await expect(hm.getByTestId("welcome-heading")).toHaveText("Welcome, Wanda!");
  await expect(hm.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await expect(hm.getByRole("button", { name: "Add to my calendar" })).toBeDisabled();
  await expect(hm.locator('a[href^="/my/"]')).toHaveCount(0);
  await hm.getByRole("link", { name: "Back to onboarding" }).click();
  await expect(editor.getByTestId("welcome-sent")).toContainText("Not sent yet");

  // E08-REQ-34: Send welcome emails the private link.
  const before = (await emailsTo(email)).length;
  // The starter handbook task has nothing to read: the dialog names it, and a file is attached on the hire's own task.
  const handbook = section.getByTestId("onboarding-task").filter({ hasText: "Staff handbook acknowledged" });
  await expect(handbook.getByTestId("onboarding-needs-file")).toHaveText("Needs a file");
  await section.getByRole("button", { name: "Send welcome", exact: true }).click();
  const send = hm.locator("[data-testid=welcome-send-dialog][open]");
  await expect(send.getByTestId("welcome-send-warning")).toContainText("“Staff handbook acknowledged” has nothing to read yet");
  await expect(send.getByRole("button", { name: "Send welcome" })).toBeEnabled();
  await send.getByRole("button", { name: "Cancel" }).click();
  await handbook.getByRole("button", { name: /^More for/ }).click();
  await hm.getByRole("menuitem", { name: "Edit" }).click();
  const taskDialog = hm.locator("[data-testid=onboarding-task-dialog][open]");
  await taskDialog.locator("#task-file-input").setInputFiles({ name: "Handbook.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 made-up handbook") });
  await expect(taskDialog.getByTestId("onboarding-task-file")).toContainText("Handbook.pdf");
  await taskDialog.getByRole("button", { name: "Save" }).click();
  await expect(hm.locator("[data-testid=onboarding-task-dialog][open]")).toHaveCount(0);
  await expect(handbook.getByTestId("onboarding-needs-file")).toHaveCount(0);
  await section.getByRole("button", { name: "Send welcome", exact: true }).click();
  await expect(send.getByTestId("welcome-send-confirm")).toBeVisible();
  await expect(send.getByTestId("welcome-send-warning")).toHaveCount(0);
  await hm.locator("[data-testid=welcome-send-dialog][open]").getByRole("button", { name: "Send welcome" }).click();
  await expect(editor.getByTestId("welcome-sent")).toContainText("Sent");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}/)![0];

  // E08-REQ-36, 39: the new hire's phone shows the welcome page without sideways scrolling.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await phone.newPage();
  const response = await page.goto(link);
  expect(response?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByTestId("welcome-heading")).toHaveText("Welcome, Wanda!");
  await expect(page.getByTestId("welcome-countdown")).toHaveText(/days to go$/);
  await expect(page.getByTestId("welcome-note")).toContainText("We're so glad it's you.");
  await expect(page.getByTestId("welcome-role")).toHaveText("Onboarding role D");
  await expect(page.getByTestId("welcome-arrival")).toHaveText("8:30 AM");
  await expect(page.getByTestId("welcome-place")).toHaveText("Fellowship hall, north door");
  await expect(page.getByTestId("welcome-contact")).toContainText("Olive Onboard");
  await expect(page.getByTestId("welcome-bring")).toContainText("A photo ID");
  await expect(page.getByTestId("welcome-schedule-item")).toContainText("9:00 AMCoffee and a tour");
  await page.getByTestId("welcome-know-item").getByText("Where to park and which door").click();
  await expect(page.getByTestId("welcome-know-item")).toContainText("The east lot");
  // Story 8.6: the new hire's own tasks link to their screens.
  await page.getByTestId("welcome-see-all").click();
  await expect(page.getByTestId("welcome-task-link").first()).toBeVisible();
  await expect(page.getByTestId("welcome-task-link").first()).toHaveAttribute("href", /\/my\/welcome-tasks\/[0-9a-f-]{36}$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Story 20.1: the first day as a calendar file.
  const download = page.waitForEvent("download");
  await page.getByTestId("welcome-calendar").click();
  expect((await download).suggestedFilename()).toBe("first-day.ics");

  // Story 20.1: from the next task's button to all done.
  await page.getByTestId("welcome-next-start").click();
  for (let guard = 0; guard < 2; guard++) {
    await expect(page.getByTestId("welcome-task-title")).toBeVisible();
    if ((await page.getByTestId("acknowledge-form").count()) > 0) {
      await page.getByTestId("acknowledge-check").check();
      await page.getByTestId("acknowledge-submit").click();
      await expect(page.getByTestId("task-done")).toBeVisible();
    } else {
      await page.getByTestId("d-address-line1").fill("1 Test Street");
      await page.getByTestId("d-address-city").fill("Testville");
      await page.getByTestId("d-address-region").fill("TS");
      await page.getByTestId("d-address-postalCode").fill("00000");
      await page.getByTestId("d-emergency-name").fill("Test Contact");
      await page.getByTestId("d-emergency-relationship").fill("Friend");
      await page.getByTestId("d-emergency-phone").fill("555 010 4242");
      await page.getByTestId("details-submit").click();
      await expect(page.getByTestId("task-done")).toBeVisible();
    }
    await page.getByTestId("task-back").click();
    if (guard === 0) await page.getByTestId("welcome-next-start").click();
  }
  await expect(page.getByTestId("welcome-all-done")).toContainText("All done. Thank you, Wanda!");
  await expect(page.getByTestId("welcome-progress")).toHaveText("2 of 2 done");
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // E08-REQ-37: noindex.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await phone.close();

  // E08-REQ-38: cancelling onboarding ends the link.
  await hm.goto(person);
  await section.getByTestId("new-hire-head").getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitem", { name: "Cancel onboarding…" }).click();
  const cancel = hm.locator("[data-testid=onboarding-cancel-dialog][open]");
  await cancel.getByLabel("Reason").fill("Changed their mind");
  await cancel.getByRole("button", { name: "Cancel onboarding" }).click();
  await expect(section.getByTestId("onboarding-cancelled")).toBeVisible();
  const again = await (await browser.newContext()).newPage();
  await again.goto(link);
  await expect(again).toHaveURL(/\/my\/expired/);
});
