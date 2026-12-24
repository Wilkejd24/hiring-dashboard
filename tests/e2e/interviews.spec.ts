import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_GOOGLE_FAKE_FILE } from "../../playwright.config";
import { wallToUtc } from "../../src/hiring/slots";
import { expectNoSeriousA11yIssues } from "./axe";
import { openTab } from "./profile-tabs";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): schedule an interview from a profile, with the fake
 * Google (GOOGLE_CALENDAR_TRANSPORT=fake) and the email capture. Nothing here reaches Google or
 * Resend. Every person is made up. Each captured `.ics` and each fake event is read and checked
 * for addresses nobody should see and for a personal-link token.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "iris.scheduler@example.org";
const HM_NAME = "Iris Scheduler";
const IVY_EMAIL = "ivan.panel.e2e@example.org";
const IVY_NAME = "Ivan Panelist";
const PAT_EMAIL = "pia.panel.e2e@example.org";
const PAT_NAME = "Pia Panelist";
const ROLE = "Choir Director";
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
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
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

/** axe in a dialog that has finished fading in (a half-faded dialog reads as low contrast). */
async function expectDialogAccessible(page: Page) {
  await page.waitForTimeout(500);
  await expectNoSeriousA11yIssues(page, { include: ["[data-testid=schedule-interview-dialog]"] });
}

async function setFake(state: Record<string, unknown>) {
  await mkdir(dirname(E2E_GOOGLE_FAKE_FILE), { recursive: true });
  await rm(E2E_GOOGLE_FAKE_FILE, { force: true });
  if (Object.keys(state).length > 0) await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify(state));
}
const readFake = async () => JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8")) as { calls: { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null }[]; events: Record<string, unknown> };

/** A church date n days from today, `YYYY-MM-DD`. */
function churchDayIn(days: number): string {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

test("a hiring manager books interviews on Google and by email; the card, the failure path and the phone menu", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`DELETE FROM calendar_connection`);
  await setFake({});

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
  await addUser(pool, IVY_EMAIL, IVY_NAME, "interviewer");
  await addUser(pool, PAT_EMAIL, PAT_NAME, "interviewer");

  const hm = await (await browser.newContext()).newPage();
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
  const noraUrl = await addCandidate(hm, "Nora Notconnected", "nora.notconnected.e2e@example.org");
  await hm.goto(roleUrl);
  const gusUrl = await addCandidate(hm, "Gus Google", "gus.google.e2e@example.org");
  await hm.goto(roleUrl);
  const failUrl = await addCandidate(hm, "Fay Failing", "gcal-fail.fay.e2e@example.org");

  // E14-REQ-10: an interviewer has no Schedule interview.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(noraUrl);
  await expect(ivy.getByRole("heading", { name: "Nora Notconnected", level: 1 })).toBeVisible();
  await expect(ivy.getByRole("button", { name: "Schedule interview" })).toHaveCount(0);

  // ---- Not connected: the .ics fallback works fully without a Google connection (E14-REQ-16).
  await hm.goto(noraUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  const dialog = hm.getByTestId("schedule-interview-dialog");
  await expect(dialog.getByTestId("schedule-not-connected")).toContainText("Google Calendar isn't connected");
  await expect(dialog.getByLabel("Title")).toHaveValue(/\S/);
  // Three fixed types and three lengths, as segmented buttons; Video is the default at 60 minutes.
  const typePicker = dialog.getByTestId("interview-type-picker");
  await expect(typePicker.getByRole("radio")).toHaveText(["Phone", "Video", "In person"]);
  await expect(typePicker.getByRole("radio", { name: "Video" })).toBeChecked();
  const lengthPicker = dialog.getByTestId("interview-length-picker");
  await expect(lengthPicker.getByRole("radio")).toHaveText(["30 minutes", "60 minutes", "90 minutes"]);
  await expect(lengthPicker.getByRole("radio", { name: "60 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Video link")).toBeVisible();
  await typePicker.getByRole("radio", { name: "Phone" }).click();
  await expect(dialog.getByLabel("Phone details")).toHaveCount(0);
  await expect(dialog.getByLabel("Video link")).toHaveCount(0);
  await lengthPicker.getByRole("radio", { name: "90 minutes" }).click();
  await typePicker.getByRole("radio", { name: "In person" }).click();
  await expect(lengthPicker.getByRole("radio", { name: "90 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Address", { exact: true })).toHaveValue(/13400 Bell Road/);
  // E14-REQ-11: the scheduler is checked and can't be removed; other staff can be added.
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeDisabled();
  await expect(dialog.getByTestId("calendar-checked-note")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: PAT_NAME }).check();
  await dialog.getByLabel("Date").fill(churchDayIn(4));
  await dialog.getByLabel("Start time").fill("10:15");
  await dialog.getByLabel("Note to Nora (optional)").fill("Please bring a sample set list.");
  await expectDialogAccessible(hm);
  await dialog.getByRole("button", { name: "Send email invites" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  const card = hm.getByTestId("interviews-card");
  await expect(card).toContainText("Email invite");
  await expect(card.getByTestId("interview-status")).toHaveText("Scheduled");
  await expect(card).toContainText(`With ${HM_NAME}, ${PAT_NAME}`);
  await expect(card).toContainText(/C[SD]T/);

  // Candidate, scheduler and the staff interviewer each get their own file; nobody sees another's address.
  // Only this spec's people (other specs share the capture file and may leave calendar files in it).
  const ours = (m: Captured) => [HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"].includes(m.to);
  await expect.poll(async () => (await allEmails()).filter((m) => m.attachments?.length && ours(m)).length).toBe(3);
  const withFiles = (await allEmails()).filter((m) => m.attachments?.length && ours(m));
  expect(withFiles.map((m) => m.to).sort()).toEqual([HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"].sort());
  const everyone = [HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"];
  for (const mail of withFiles) {
    const file = mail.attachments![0];
    expect(file).toMatchObject({ filename: "invite.ics", contentType: "text/calendar; method=REQUEST; charset=UTF-8" });
    expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
    expect(file.content).toContain(`mailto:${mail.to}`);
    for (const other of everyone.filter((a) => a !== mail.to)) expect(file.content).not.toContain(other);
    expect(file.content).not.toContain("/my/open/");
    expect(mail.text).not.toContain("/my/open/");
  }
  const noraMail = withFiles.find((m) => m.to === "nora.notconnected.e2e@example.org")!;
  expect(noraMail.subject).toBe("Your interview is booked");
  expect(noraMail.replyTo).toBe(HM_EMAIL);
  // Messages shows the candidate's email as Sent, with no Retry.
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("Your interview is booked");
  await expect(hm.getByRole("button", { name: /Try again|Send again/ })).toHaveCount(0);

  // ---- Connected through the fake Google.
  await hm.goto("/settings/calendar");
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_OWNER}`);
  const day = churchDayIn(5);
  const busyStart = wallToUtc(day, 11 * 60)!;
  const state = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...state, busy: [{ start: busyStart.toISOString(), end: new Date(busyStart.getTime() + 3600_000).toISOString() }] }));

  // Settings > Calendar: no interview-type editor any more.
  await hm.goto("/settings/calendar");
  await expect(hm.getByTestId("interview-types")).toHaveCount(0);
  await expectNoSeriousA11yIssues(hm);

  await hm.goto(gusUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await expect(dialog.getByTestId("interview-type-picker").getByRole("radio", { name: "Video" })).toBeChecked();
  await expect(dialog.getByTestId("interview-length-picker").getByRole("radio", { name: "60 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Video link")).toHaveCount(0); // connected: Video is a Google Meet link
  await expect(dialog.getByTestId("calendar-checked-note")).toHaveText("Times shown are when Iris is free.");
  // E15-REQ-03: a colleague whose calendar can't be read is named, and no times are suggested.
  const before = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...before, calendars: { [PAT_EMAIL]: { unreadable: true } } }));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByRole("checkbox", { name: PAT_NAME }).check();
  await expect(dialog.getByTestId("calendar-unreadable")).toContainText(`Couldn't read ${PAT_NAME}'s calendar`);
  await expect(dialog.getByTestId("slot")).toHaveCount(0);
  await expectDialogAccessible(hm);
  await dialog.getByRole("checkbox", { name: PAT_NAME }).uncheck();
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeDisabled();
  await expect(dialog.getByText("Time (Central Time)")).toBeVisible();
  // E14-REQ-12: suggestions, at most 3 a day until "Show more".
  const suggestions = dialog.getByTestId("suggested-times");
  await expect(suggestions).toBeVisible();
  const firstDay = suggestions.getByTestId("slot-day").first();
  await expect(firstDay.getByTestId("slot")).toHaveCount(3);
  await firstDay.getByRole("button", { name: "Show more" }).click();
  expect(await firstDay.getByTestId("slot").count()).toBeGreaterThan(3);
  await expectDialogAccessible(hm);

  // E14-REQ-13: another time that overlaps a busy block warns, and Book still works.
  await dialog.getByTestId("pick-another-time").click();
  await dialog.getByLabel("Date").fill(day);
  await dialog.getByLabel("Start time").fill("11:00");
  await expect(dialog.getByTestId("busy-warning")).toHaveText("You're busy then.");
  await dialog.getByLabel("Start time").fill("14:00");
  await expect(dialog.getByTestId("busy-warning")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to suggestions" }).click();
  await firstDay.getByTestId("slot").first().click();
  await expect(dialog.getByTestId("chosen-time")).toContainText("Central Time");
  await dialog.getByRole("button", { name: "Book interview" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card")).toContainText("Google Calendar");
  await expect(hm.getByTestId("interviews-card").getByRole("link", { name: "Google Meet link" })).toHaveAttribute("href", /^https:\/\/meet\.google\.com\//);

  // The event Google was asked to make: sendUpdates=all, no staff email from the app, no token anywhere.
  const fake = await readFake();
  const insert = fake.calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
  expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
  const eventBody = JSON.stringify(insert.body);
  expect(eventBody).not.toContain("/my/open/");
  expect(eventBody).toContain("gus.google.e2e@example.org");
  expect(eventBody).not.toContain(HM_EMAIL);
  await expect.poll(async () => (await emailsTo("gus.google.e2e@example.org")).length).toBe(1);
  const gusMail = (await emailsTo("gus.google.e2e@example.org"))[0];
  expect(gusMail.attachments).toBeUndefined();
  expect(gusMail.text).toContain(`You'll also get a calendar invite from ${FAKE_OWNER}.`);
  expect(gusMail.text).not.toContain("/my/open/");
  expect((await emailsTo(PAT_EMAIL)).filter((m) => m.subject.startsWith("Interview:"))).toHaveLength(1); // only the earlier .ics one

  // ---- E14-REQ-15: Google fails; nothing saved; "Send email invites instead" books by .ics.
  await hm.goto(failUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("interview-type-picker").getByRole("radio", { name: "In person" }).click();
  await firstDay.getByTestId("slot").first().click();
  await dialog.getByRole("button", { name: "Book interview" }).click();
  await expect(dialog.getByTestId("schedule-failure")).toContainText("Google Calendar didn't respond");
  await expect(dialog.getByTestId("try-again")).toBeVisible();
  expect((await pool.query(`SELECT 1 FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Fay Failing'`)).rowCount).toBe(0);
  await dialog.getByTestId("send-ics-instead").click();
  await expect(dialog.getByLabel("Address", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Send email invites" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card")).toContainText("Email invite");

  // ---- E14-REQ-18: Held once its end is past; a Google row says its changes won't reach Google when the calendar is disconnected.
  await pool.query(`UPDATE interview SET starts_at = now() - interval '2 hours' WHERE application_id = (SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = 'Gus Google')`);
  await pool.query(`DELETE FROM calendar_connection`);
  await hm.goto(gusUrl);
  const gusCard = hm.getByTestId("interviews-card");
  await expect(gusCard.getByTestId("interview-status")).toHaveText("Held");
  await expect(gusCard.getByTestId("calendar-disconnected-note")).toHaveText("Calendar disconnected: changes won't reach Google");
  // An interviewer sees the card too.
  await ivy.goto(gusUrl);
  await expect(ivy.getByTestId("interviews-card")).toContainText("Held");

  // ---- Phone: the action is in More; the header has no button.
  await hm.setViewportSize({ width: 390, height: 800 });
  await hm.goto(failUrl);
  await expect(hm.getByRole("button", { name: "Schedule interview" })).toBeHidden();
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitem", { name: "Schedule interview" }).click();
  await expect(hm.getByTestId("schedule-interview-dialog")).toBeVisible();
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectDialogAccessible(hm);

  // ---- Audit: ids, counts and enums only (INV-9).
  const audit = await pool.query<{ action: string; details: string }>(`SELECT action, details::text FROM audit_event WHERE action IN ('interview.scheduled', 'interview.invites_sent')`);
  expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["interview.scheduled", "interview.invites_sent"]));
  expect(JSON.stringify(audit.rows)).not.toContain("@");
  await pool.end();
});

test("story 14.3: change and cancel from the card; who sees the actions, Reconnect needed and the outcome prompt", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`DELETE FROM calendar_connection`);
  await setFake({});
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
  await addUser(pool, IVY_EMAIL, IVY_NAME, "interviewer");

  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("Youth Worship Leader");
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  const calUrl = await addCandidate(hm, "Cal Changeable", "cal.changeable.e2e@example.org");
  await hm.goto(roleUrl);
  const ollieUrl = await addCandidate(hm, "Ollie Outcome", "ollie.outcome.e2e@example.org");

  // Connect the fake Google and book Cal on Google.
  await hm.goto("/settings/calendar");
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_OWNER}`);
  await hm.goto(calUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  const dialog = hm.getByTestId("schedule-interview-dialog");
  await dialog.getByTestId("slot").first().click();
  await dialog.getByRole("button", { name: "Book interview" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  const card = hm.getByTestId("interviews-card");
  await expect(card.getByTestId("interview-status")).toHaveText("Scheduled");
  await expect(card.getByTestId("change-interview")).toBeVisible();
  await expect(card.getByTestId("cancel-interview")).toBeVisible();

  // E14-REQ-20: an interviewer sees no actions.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(calUrl);
  await expect(ivy.getByTestId("interviews-card")).toContainText("Scheduled");
  await expect(ivy.getByTestId("change-interview")).toHaveCount(0);
  await expect(ivy.getByTestId("cancel-interview")).toHaveCount(0);

  // E14-REQ-20: Change opens the dialog with the current values; a new time patches the event and tells the candidate.
  await card.getByTestId("change-interview").click();
  const change = hm.getByTestId("change-interview-dialog");
  await expect(change.getByLabel("Title")).toHaveValue(/\S/);
  await expect(change.getByTestId("interview-length-picker").getByRole("radio", { name: "60 minutes" })).toBeChecked();
  await expect(change.getByRole("checkbox", { name: HM_NAME })).toBeDisabled();
  const time = change.getByLabel("Start time");
  const before = await time.inputValue();
  await time.fill(before === "16:45" ? "16:30" : "16:45");
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=change-interview-dialog]"] });
  await change.getByRole("button", { name: "Save changes" }).click();
  await expect(change).toBeHidden();
  await expect.poll(async () => (await emailsTo("cal.changeable.e2e@example.org")).map((m) => m.subject)).toContain("Your interview has moved");
  const moved = (await emailsTo("cal.changeable.e2e@example.org")).find((m) => m.subject === "Your interview has moved")!;
  expect(moved.text).toMatch(/\nWas: .+\n/);
  const patch = (await readFake()).calls.find((c) => c.method === "PATCH")!;
  expect(patch.query.sendUpdates).toBe("all");
  expect(JSON.stringify(patch.body)).not.toContain("/my/open/");

  // E14-REQ-21: Cancel with a note.
  await card.getByTestId("cancel-interview").click();
  const cancel = hm.getByTestId("cancel-interview-dialog");
  await expect(cancel.getByTestId("confirm-cancel-interview")).toBeVisible();
  // The dialog fades in over 160 ms; axe reads the colours once it has settled.
  await cancel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=cancel-interview-dialog]"] });
  await cancel.getByLabel("Note to the candidate (optional)").fill("We chose another direction. Thank you.");
  await cancel.getByTestId("confirm-cancel-interview").click();
  await expect(cancel).toBeHidden();
  await expect(card.getByTestId("interview-status")).toHaveText("Cancelled");
  await expect(card.getByTestId("change-interview")).toHaveCount(0);
  await expect(card.getByTestId("cancel-interview")).toHaveCount(0);
  await expect.poll(async () => (await emailsTo("cal.changeable.e2e@example.org")).map((m) => m.subject).find((s) => s.endsWith("is cancelled"))).toBeTruthy();
  const cancelled = (await emailsTo("cal.changeable.e2e@example.org")).find((m) => m.subject.endsWith("is cancelled"))!;
  expect(cancelled.text).toContain("We chose another direction. Thank you.");
  expect((await readFake()).calls.find((c) => c.method === "DELETE")!.query.sendUpdates).toBe("all");

  // E14-REQ-22: Reconnect needed turns Change and Cancel off on a Google interview.
  await hm.goto(ollieUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("slot").first().click();
  await dialog.getByRole("button", { name: "Book interview" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("change-interview")).toBeVisible();
  await pool.query(`UPDATE calendar_connection SET status = 'reconnect_needed', reconnect_needed_at = now()`);
  await hm.goto(ollieUrl);
  const reconnect = hm.getByTestId("interview-reconnect").getByRole("link", { name: "Reconnect Google Calendar to change this interview" });
  await expect(reconnect).toHaveAttribute("href", "/settings/calendar");
  await expect(hm.getByTestId("change-interview")).toHaveCount(0);
  await expect(hm.getByTestId("cancel-interview")).toHaveCount(0);

  // E14-REQ-24: an outcome never cancels; the card prompts instead.
  await pool.query(`UPDATE calendar_connection SET status = 'connected', reconnect_needed_at = NULL`);
  await pool.query(
    `UPDATE application SET outcome = 'declined', outcome_reason = 'other', decided_at = now() WHERE id = (SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = 'Ollie Outcome')`,
  );
  await hm.goto(ollieUrl);
  await expect(hm.getByTestId("interview-status")).toHaveText("Scheduled");
  await expect(hm.getByTestId("interview-outcome-prompt")).toHaveText("Still scheduled · cancel?");
  await expect(hm.getByTestId("change-interview")).toHaveCount(0);
  await hm.getByTestId("interview-outcome-prompt").click();
  await expect(hm.getByTestId("cancel-interview-dialog")).toBeVisible();
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const audit = await pool.query<{ action: string; details: string }>(`SELECT action, details::text FROM audit_event WHERE action IN ('interview.changed', 'interview.cancelled')`);
  expect(audit.rows.map((r) => r.action).sort()).toEqual(["interview.cancelled", "interview.changed"]);
  expect(JSON.stringify(audit.rows)).not.toMatch(/@|chose another/);
  await pool.end();
});
