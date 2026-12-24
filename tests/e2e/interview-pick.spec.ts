import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, request as playwrightRequest, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_GOOGLE_FAKE_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { openTab } from "./profile-tabs";

/**
 * Epic 14, story 14.5 (E14-REQ-40..46): the hiring manager lets the candidate pick a time ("Any of my
 * open times" and "Only these times"); the candidate picks on `/my` at 390 and 1280; "That time was just
 * taken"; "None of these work"; Needs you; the Google fallback; Copy scheduling link. The fake Google
 * (GOOGLE_CALENDAR_TRANSPORT=fake) and the email capture stand in for Google and Resend. Every person is made up.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "rena.scheduler.e2e@example.org";
const HM_NAME = "Rena Scheduler";
const ROLE = "Worship Pastor";
const FAKE_OWNER = "calendar.fake@example.org";

type Captured = { to: string; subject: string; text: string; replyTo?: string; attachments?: { filename: string; contentType: string; content: string }[] };

async function allEmails(): Promise<Captured[]> {
  try {
    return (await readFile(E2E_EMAIL_FILE, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured);
  } catch {
    return [];
  }
}
const emailsTo = async (address: string) => (await allEmails()).filter((m) => m.to === address);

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

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, appRole]);
}

async function addCandidate(page: Page, name: string, email: string) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

const readFake = async () => JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8")) as { calls: { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null }[]; events: Record<string, unknown>; busy: { start: string; end: string }[] };
async function patchFake(patch: Record<string, unknown>) {
  await mkdir(dirname(E2E_GOOGLE_FAKE_FILE), { recursive: true });
  let state: Record<string, unknown> = {};
  try {
    state = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  } catch {
    state = {};
  }
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...state, ...patch }));
}

/** A church date n days from today, `YYYY-MM-DD`. */
function churchDayIn(days: number): string {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/**
 * Selects the first offered day that still has two times or more. Late in the church's day, today (the first day
 * offered) can have only one left, and the backup choice needs two.
 */
async function openDayWithTwoTimes(picker: import("@playwright/test").Locator) {
  const days = picker.getByTestId("pick-day");
  for (let i = 0; i < (await days.count()); i++) {
    const day = days.nth(i);
    // Retried until the page has taken the tap (it may not be interactive yet).
    await expect(async () => {
      await day.click();
      await expect(day).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
    }).toPass();
    if ((await picker.getByTestId("pick-time-chip").count()) >= 2) return;
  }
  throw new Error("No offered day has two times.");
}

/** Opens the personal link from the newest "Pick a time" email to `address` in a fresh context. */
async function openCandidate(browser: import("@playwright/test").Browser, address: string, width: number) {
  const mail = (await emailsTo(address)).filter((m) => m.subject === "Pick a time for your interview").at(-1)!;
  const link = mail.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  await page.goto(link);
  await expect(page).toHaveURL(/\/my$/);
  return page;
}

test("the hiring manager lets candidates pick: open times, hand-picked times, taken, none work, fallback, link, withdraw", async ({ browser }) => {
  test.setTimeout(480_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`DELETE FROM calendar_connection`);
  await mkdir(dirname(E2E_GOOGLE_FAKE_FILE), { recursive: true });
  await rm(E2E_GOOGLE_FAKE_FILE, { force: true });

  if ((await pool.query(`SELECT 1 FROM "user"`)).rowCount === 0) {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  }
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");

  const hmContext = await browser.newContext();
  await hmContext.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:3100" });
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  const piaUrl = await addCandidate(hm, "Pia Picker", "pia.picker.e2e@example.org");
  await hm.goto(roleUrl);
  const hanUrl = await addCandidate(hm, "Han Handpicked", "han.handpicked.e2e@example.org");
  await hm.goto(roleUrl);
  const finUrl = await addCandidate(hm, "Fin Fallback", "gcal-fail.fin.e2e@example.org");

  // ---- Not connected: "Any of my open times" is unavailable and says why; "Only these times" still works (E14-REQ-40).
  await hm.goto(hanUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  const dialog = hm.getByTestId("schedule-interview-dialog");
  await dialog.getByTestId("mode-pick").click();
  await expect(dialog.getByTestId("mode-pick")).toHaveText("Let Han pick a time");
  await expect(dialog.getByTestId("offer-mode-open")).toBeDisabled();
  await expect(dialog).toContainText("connect Google Calendar in Settings first");
  await expect(dialog.getByTestId("offer-mode-slots")).toBeChecked();
  await hm.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // ---- Connect the fake Google.
  await hm.goto("/settings/calendar");
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_OWNER}`);

  // ---- Any of my open times (the default) for Pia.
  await hm.goto(piaUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("mode-pick").click();
  await expect(dialog.getByTestId("offer-mode-open")).toBeChecked();
  await expect(dialog.getByTestId("offer-window")).toHaveValue("14");
  await expect(dialog.getByTestId("offer-window").locator("option")).toHaveText(["The next 7 days", "The next 14 days", "The next 21 days"]);
  await dialog.getByLabel("Note to Pia (optional)").fill("Looking forward to talking.");
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=schedule-interview-dialog]"] });
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  const card = hm.getByTestId("interviews-card");
  await expect(card.getByTestId("interview-status")).toHaveText("Times offered");
  await expect(card.getByTestId("offered-details")).toContainText("Any open time over the next 14 days");
  await expect(card.getByTestId("copy-scheduling-link")).toBeVisible();
  await expect(card.getByTestId("offer-new-times")).toBeVisible();
  await expect(card.getByTestId("cancel-offer")).toBeVisible();
  // No calendar event is made by an offer (D14-6).
  expect((await readFake()).calls.filter((c) => c.path.includes("/events"))).toEqual([]);
  await expect.poll(async () => (await emailsTo("pia.picker.e2e@example.org")).filter((m) => m.subject === "Pick a time for your interview").length).toBe(1);

  // ---- Copy scheduling link: a personal /my link of the existing kind.
  await card.getByTestId("copy-scheduling-link").click();
  await expect.poll(async () => hm.evaluate(() => navigator.clipboard.readText())).toMatch(/\/my\/open\/[A-Za-z0-9_-]+$/);

  // ---- The candidate, on a phone: day strip, time chips, confirm.
  const pia = await openCandidate(browser, "pia.picker.e2e@example.org", 390);
  const picker = pia.getByTestId("pick-time");
  await expect(picker.getByRole("heading", { name: "Pick a time for your interview" })).toBeVisible();
  await expect(picker).toContainText("Looking forward to talking.");
  const dayButtons = picker.getByTestId("pick-day");
  expect(await dayButtons.count()).toBeGreaterThan(3);
  expect(await noHorizontalScroll(pia)).toBe(true);
  await expectNoSeriousA11yIssues(pia);
  // Block a time the page showed, then pick it: "That time was just taken", fresh times shown.
  await openDayWithTwoTimes(picker);
  const chips = picker.getByTestId("pick-time-chip");
  const chipCount = await chips.count();
  expect(chipCount).toBeGreaterThan(0);
  await chips.first().click();
  // A backup is required when at least two times are open.
  await expect(picker.getByTestId("pick-step")).toContainText("backup");
  await expect(picker.getByTestId("pick-confirm-button")).toBeDisabled();
  await chips.nth(1).click();
  await expect(picker.getByTestId("pick-confirm")).toContainText("Central Time");
  const events = (await pool.query<{ n: string }>(`SELECT count(*) AS n FROM interview WHERE status = 'scheduled'`)).rows[0].n;
  expect(events).toBe("0");
  // The whole window fills up on the calendar after the page loaded.
  const stateBefore = await readFake();
  const now = Date.now();
  await patchFake({ busy: [{ start: new Date(now).toISOString(), end: new Date(now + 30 * 86_400_000).toISOString() }] });
  await picker.getByTestId("pick-confirm-button").click();
  await expect(picker.getByTestId("pick-error")).toContainText("That time was just taken");
  await expect(picker.getByTestId("pick-confirm")).toHaveCount(0);
  expect((await readFake()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events")).length).toBe(stateBefore.calls.filter((c) => c.method === "POST" && c.path.endsWith("/events")).length);
  // Free again: pick on the next day's list, confirm, booked.
  await patchFake({ busy: [] });
  await pia.reload();
  await picker.getByTestId("pick-day").nth(1).click();
  await picker.getByTestId("pick-time-chip").first().click();
  await picker.getByTestId("pick-time-chip").nth(1).click();
  await picker.getByTestId("pick-confirm-button").click();
  await expect(pia.getByTestId("pick-requested")).toContainText("Requested · waiting for confirmation");
  await expect(pia.getByTestId("pick-requested")).toContainText("Backup:");
  expect(await noHorizontalScroll(pia)).toBe(true);
  await expectNoSeriousA11yIssues(pia);
  // A reload still says Requested (the server holds it), and the candidate can change it.
  await pia.reload();
  await expect(pia.getByTestId("pick-requested")).toBeVisible();
  await expect(pia.getByTestId("pick-change")).toBeVisible();

  // Nothing is booked: no Google event, no "booked" email to the candidate. The hiring manager is emailed.
  await expect.poll(async () => (await emailsTo(HM_EMAIL)).filter((m) => /requested .* for Worship Pastor/.test(m.subject)).length).toBe(1);
  expect((await readFake()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"))).toEqual([]);
  expect((await emailsTo("pia.picker.e2e@example.org")).filter((m) => m.subject === "Your interview is booked")).toEqual([]);
  const requestMail = (await emailsTo(HM_EMAIL)).filter((m) => /requested/.test(m.subject)).at(-1)!;
  const confirmLink = requestMail.text.match(/Confirm: (\S+)/)![1];
  expect(confirmLink).toMatch(/\/interviews\/confirm\//);
  await hm.goto(piaUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card").getByTestId("interview-status")).toHaveText("Time requested");
  await expect(hm.getByTestId("confirm-request")).toBeVisible();
  await expect(hm.getByTestId("offer-new-times")).toHaveText("Offer other times");
  await hm.goto("/today");
  await expect(hm.getByTestId("today-row").filter({ hasText: "Pia Picker" }).getByTestId("today-confirm")).toBeVisible();

  // An email scanner has no session: opening the link goes to sign-in and books nothing.
  const anonymous = await playwrightRequest.newContext();
  const scanned = await anonymous.get(confirmLink, { maxRedirects: 0 });
  expect(scanned.status()).toBe(303);
  expect(scanned.headers().location).toContain("/sign-in?next=");
  await anonymous.dispose();
  expect((await readFake()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"))).toEqual([]);

  // The signed-in hiring manager clicks Confirm in the email: booked as story 2 books, with a banner.
  await hm.goto(confirmLink);
  await expect(hm).toHaveURL(/notice=confirmed/);
  await expect(hm.getByTestId("request-notice")).toContainText("Confirmed");
  await expect.poll(async () => (await emailsTo("pia.picker.e2e@example.org")).filter((m) => m.subject === "Your interview is booked").length).toBe(1);
  const fake = await readFake();
  const insert = fake.calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
  expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
  expect(JSON.stringify(insert.body)).not.toContain("/my/open/");
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card").getByTestId("interview-status")).toHaveText("Scheduled");
  await expect(hm.getByTestId("interviews-card")).toContainText("Google Calendar");
  // The link works once.
  await hm.goto(confirmLink);
  await expect(hm.getByTestId("request-notice")).toContainText("already confirmed");
  expect((await readFake()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"))).toHaveLength(1);
  await pia.context().close();

  // ---- Only these times for Han: two typed times; the candidate sees exactly those, then says none work.
  await hm.goto(hanUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("mode-pick").click();
  await dialog.getByTestId("offer-mode-slots").check();
  await expect(dialog.getByTestId("offer-times")).toBeDisabled();
  for (const [n, time] of [[3, "11:00"], [4, "14:30"]] as const) {
    await dialog.getByLabel("Add a time: date").fill(churchDayIn(n));
    await dialog.getByLabel("Start time").fill(time);
    await dialog.getByTestId("offer-add-time").click();
  }
  await expect(dialog.getByTestId("offer-chosen")).toContainText("2 chosen");
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=schedule-interview-dialog]"] });
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).length).toBe(1);
  const hanMail = (await emailsTo("han.handpicked.e2e@example.org"))[0];
  expect(hanMail.text).toContain("Central Time");
  expect(hanMail.text).toMatch(/\n- .*(11:00 AM|14:30|2:30 PM)/);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("offered-details")).toContainText(/11:00 AM/);

  const han = await openCandidate(browser, "han.handpicked.e2e@example.org", 1280);
  const hanPicker = han.getByTestId("pick-time");
  await expect(hanPicker.getByTestId("pick-day")).toHaveCount(2);
  await expectNoSeriousA11yIssues(han);
  await hanPicker.getByTestId("none-work").click();
  await hanPicker.getByLabel("Tell us what would work (optional)").fill("Evenings after 6 work best.");
  await hanPicker.getByTestId("none-send").click();
  await expect(hanPicker.getByTestId("none-sent")).toBeVisible();
  await han.context().close();

  // Today: none of the times work, with other times offered from the row; the card shows the note.
  await hm.goto("/today");
  const row = hm.getByTestId("today-row").filter({ hasText: "Han Handpicked" });
  await expect(row).toContainText("None of the times work for Han Handpicked");
  await expect(row.getByTestId("today-action")).toHaveText("Offer other times");
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("none-work-note")).toContainText("Evenings after 6 work best.");

  // ---- Offer new times; withdraw (the candidate is told, no calendar file).
  await hm.getByTestId("offer-new-times").click();
  const again = hm.getByTestId("offer-again-dialog");
  await expect(again.getByTestId("mode-pick")).toHaveCount(0);
  await again.getByTestId("offer-mode-slots").check();
  await again.getByLabel("Add a time: date").fill(churchDayIn(6));
  await again.getByLabel("Start time").fill("11:00");
  await again.getByTestId("offer-add-time").click();
  await again.getByLabel("Add a time: date").fill(churchDayIn(7));
  await again.getByLabel("Start time").fill("11:00");
  await again.getByTestId("offer-add-time").click();
  await again.getByTestId("offer-times").click();
  await expect(again).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).length).toBe(2);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("none-work-note")).toHaveCount(0);
  // All times passed: the card says so and keeps both actions.
  await pool.query(`UPDATE interview_slot SET starts_at = now() - interval '2 days' - (random() * interval '1 hour') WHERE interview_id IN (SELECT i.id FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Han Handpicked')`);
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("all-offered-passed")).toHaveText("All offered times have passed");
  await expect(hm.getByTestId("offer-new-times")).toBeVisible();
  await hm.getByTestId("cancel-offer").click();
  await hm.getByTestId("cancel-offer-dialog").getByLabel("Note to Han (optional)").fill("We found another time with you by phone.");
  await hm.getByTestId("cancel-offer-confirm").click();
  await expect(hm.getByTestId("cancel-offer-dialog")).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).at(-1)?.subject).toBe("Your interview times are withdrawn");
  const withdrawn = (await emailsTo("han.handpicked.e2e@example.org")).at(-1)!;
  expect(withdrawn.attachments).toBeUndefined();
  expect(withdrawn.text).toContain("We found another time with you by phone.");
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card").getByTestId("interview-status")).toHaveText("Cancelled");

  // ---- Google fails at the pick (a 503 on the insert): booked by email invite, the card says Email invite.
  await hm.goto(finUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("mode-pick").click();
  await dialog.getByTestId("offer-mode-slots").check();
  for (const [n, time] of [[3, "11:00"], [4, "11:00"]] as const) {
    await dialog.getByLabel("Add a time: date").fill(churchDayIn(n));
    await dialog.getByLabel("Start time").fill(time);
    await dialog.getByTestId("offer-add-time").click();
  }
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await emailsTo("gcal-fail.fin.e2e@example.org")).length).toBe(1);
  const fin = await openCandidate(browser, "gcal-fail.fin.e2e@example.org", 390);
  await fin.getByTestId("pick-time-chip").first().click();
  await fin.getByTestId("pick-day").nth(1).click();
  await fin.getByTestId("pick-time-chip").first().click();
  await fin.getByTestId("pick-confirm-button").click();
  await expect(fin.getByTestId("pick-requested")).toBeVisible();
  await fin.context().close();
  await hm.goto(finUrl);
  await openTab(hm, "Overview");
  await hm.getByTestId("confirm-request").click();
  await expect.poll(async () => (await pool.query(`SELECT via, fallback_at IS NOT NULL AS fallback FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Fin Fallback'`)).rows[0]).toEqual({ via: "ics", fallback: true });
  await expect.poll(async () => (await emailsTo("gcal-fail.fin.e2e@example.org")).filter((m) => m.attachments?.length).length).toBe(1);
  await hm.goto("/today");
  await expect(hm.getByTestId("today-row").filter({ hasText: "Fin Fallback" })).toContainText("booked by email invite: Google didn’t respond");

  // ---- INV-9: ids, counts and enums only.
  const audit = await pool.query<{ action: string; details: string }>(
    `SELECT action, details::text FROM audit_event WHERE action IN ('interview.times_offered', 'interview.time_requested', 'interview.confirmed', 'interview.none_work', 'interview.pick_refused', 'interview.offer_cancelled', 'interview.link_copied')`,
  );
  expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["interview.times_offered", "interview.time_requested", "interview.none_work", "interview.pick_refused"]));
  expect(JSON.stringify(audit.rows)).not.toContain("@");
  expect(JSON.stringify(audit.rows)).not.toContain("Evenings");
  // Leave nothing behind for the specs that count interviews and alerts (they share this database).
  const mine = `SELECT i.id FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.email LIKE '%.e2e@example.org' AND p.name IN ('Pia Picker', 'Han Handpicked', 'Fin Fallback')`;
  await pool.query(`DELETE FROM interview_slot WHERE interview_id IN (${mine})`);
  await pool.query(`DELETE FROM interview_interviewer WHERE interview_id IN (${mine})`);
  await pool.query(`DELETE FROM interview WHERE id IN (${mine})`);
  await pool.end();
});

test("story 15.3: two interviewers each answer; one Doesn't work asks about the backup, and it books when both confirm", async ({ browser }) => {
  test.setTimeout(150_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const hmEmail = "tess.scheduler.e2e@example.org";
  const panelEmail = "ivo.panel.e2e@example.org";
  const candidateEmail = "bo.both.e2e@example.org";
  await pool.query(`DELETE FROM calendar_connection`);
  await rm(E2E_GOOGLE_FAKE_FILE, { force: true });
  await addUser(pool, hmEmail, "Tess Scheduler", "hiring_manager");
  await addUser(pool, panelEmail, "Ivo Panel", "interviewer");

  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, hmEmail);
  await hm.goto("/settings/calendar");
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_OWNER}`);
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("Youth Director");
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  const url = await addCandidate(hm, "Bo Both", candidateEmail);

  await hm.getByRole("button", { name: "Schedule interview" }).click();
  const dialog = hm.getByTestId("schedule-interview-dialog");
  await dialog.getByTestId("mode-pick").click();
  await dialog.getByTestId("offer-mode-slots").check();
  await dialog.getByTestId("interviewers").getByLabel("Ivo Panel").check();
  for (const n of [5, 6]) {
    await dialog.getByLabel("Add a time: date").fill(churchDayIn(n));
    await dialog.locator("#offer-time").fill("13:00");
    await dialog.getByTestId("offer-add-time").click();
  }
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await emailsTo(candidateEmail)).length).toBe(1);
  const bo = await openCandidate(browser, candidateEmail, 390);
  await bo.getByTestId("pick-time-chip").first().click();
  await bo.getByTestId("pick-day").nth(1).click();
  await bo.getByTestId("pick-time-chip").first().click();
  await bo.getByTestId("pick-confirm-button").click();
  await expect(bo.getByTestId("pick-requested")).toBeVisible();
  await bo.context().close();
  await expect.poll(async () => (await emailsTo(panelEmail)).filter((m) => /Can you make/.test(m.subject)).length).toBe(1);

  // The interviewer (no candidate.manage) lands on their own list and says the first choice doesn't work.
  const panel = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(panel, panelEmail);
  await panel.goto("/today");
  const askRow = panel.getByTestId("today-row").filter({ hasText: "Bo Both" });
  await expect(askRow).toContainText("Can you make Bo Both");
  await expectNoSeriousA11yIssues(panel);
  await panel.getByTestId("ask-decline").click();
  await expect(askRow).toContainText("Backup time");

  // The scheduler sees who has and hasn't answered, and answers for both.
  await hm.goto(url);
  await openTab(hm, "Overview");
  const card = hm.getByTestId("interviews-card");
  await expect(card.getByTestId("requested-time")).toContainText("Asking about the backup");
  await expect(card.getByTestId("interviewer-answer")).toHaveCount(2);
  await expect(card.getByTestId("confirm-request")).toHaveCount(0);
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=interviews-card]"] });
  await card.getByTestId("behalf-confirm").click();
  await expect(card.getByTestId("interviewer-answers")).toContainText("Confirmed");
  await expect(card.getByTestId("interview-status")).toHaveText("Time requested");
  await card.getByTestId("answer-confirm").click();
  await expect(card.getByTestId("interview-status")).toHaveText("Scheduled");

  const mine = `SELECT i.id FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.email = '${candidateEmail}'`;
  await pool.query(`DELETE FROM interview_slot WHERE interview_id IN (${mine})`);
  await pool.query(`DELETE FROM interview_interviewer WHERE interview_id IN (${mine})`);
  await pool.query(`DELETE FROM interview WHERE id IN (${mine})`);
  await pool.end();
});
