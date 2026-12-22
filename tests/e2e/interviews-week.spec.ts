import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Epic 14, story 14.4 (E14-REQ-30..33): interviews on Needs you and the Roles page, the calendar
 * alerts, and "Your interview" on /my with "Add to calendar". Interviews are written straight to the
 * database (booking is story 14.2's spec). Every person is made up.
 */

const HM_EMAIL = "wren.week.e2e@example.org";
const IVY_EMAIL = "ivo.week.e2e@example.org";
const PAT_EMAIL = "pia.week.e2e@example.org";
const ROLE = "Week Organist";
const QUINN = { name: "Quinn Weekly", email: "quinn.weekly.e2e@example.org" };
const RAE = { name: "Rae Weekly", email: "rae.weekly.e2e@example.org" };
const SAM = { name: "Sam Moved", email: "sam.moved.e2e@example.org" };

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Captured).filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

async function addCandidate(page: Page, person: { name: string; email: string }) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(person.name);
  await dialog.getByLabel("Email address").fill(person.email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: person.name, level: 1 })).toBeVisible();
}

const churchDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
const HOUR = 3_600_000;

test("interviews this week, calendar alerts and Your interview with Add to calendar", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    for (const [email, name, role] of [
      [HM_EMAIL, "Wren Weekly Manager", "hiring_manager"],
      [IVY_EMAIL, "Ivo Weekly Panel", "interviewer"],
      [PAT_EMAIL, "Pia Weekly Panel", "interviewer"],
    ]) {
      await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role]);
    }
    await pool.query(`DELETE FROM calendar_connection`);

    const hm = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(hm, HM_EMAIL);
    await hm.goto("/roles");
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/setup$/);
    const roleUrl = hm.url().replace(/\/setup$/, "");
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
    for (const person of [QUINN, RAE, SAM]) {
      await hm.goto(roleUrl);
      await addCandidate(hm, person);
    }

    const id = async (email: string) => (await pool.query<{ id: string }>(`SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.email = $1`, [email])).rows[0].id;
    const user = async (email: string) => (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0].id;
    const [hmId, ivyId, patId] = [await user(HM_EMAIL), await user(IVY_EMAIL), await user(PAT_EMAIL)];
    const [quinn, rae, sam] = [await id(QUINN.email), await id(RAE.email), await id(SAM.email)];

    async function interview(applicationId: string, over: { title: string; startsAt: Date; status?: string; google?: string; interviewers: string[]; cancelledAt?: Date }) {
      const iid = uuidv7();
      await pool.query(
        `INSERT INTO interview (id, application_id, title, status, starts_at, length_minutes, place_kind, meet_url, note, via, ical_uid, sequence, scheduled_by, cancelled_at, google_change, google_change_at)
         VALUES ($1, $2, $3, $4, $5, 45, 'meet', 'https://meet.google.com/abc-defg-hij', 'Bring a sample set list.', 'google', $6, 2, $7, $8, $9, $10)`,
        [iid, applicationId, over.title, over.status ?? "scheduled", over.startsAt, `${iid}@google.com`, hmId, over.cancelledAt ?? null, over.google ?? null, over.google ? new Date() : null],
      );
      for (const u of over.interviewers) await pool.query(`INSERT INTO interview_interviewer (interview_id, user_id) VALUES ($1, $2)`, [iid, u]);
      return iid;
    }

    const soon = new Date(Date.now() + 2 * HOUR);
    const quinnStart = new Date(Date.now() + 26 * HOUR);
    const quinnInterview = await interview(quinn, { title: "Phone screen", startsAt: quinnStart, interviewers: [hmId, ivyId] });
    await interview(rae, { title: "Second look", startsAt: soon, interviewers: [hmId, patId] });
    await interview(sam, { title: "Moved one", startsAt: new Date(Date.now() + 3 * 86_400_000), google: "moved", interviewers: [hmId] });
    await interview(sam, { title: "Gone one", startsAt: new Date(Date.now() + 4 * 86_400_000), google: "cancelled", status: "cancelled", cancelledAt: new Date(), interviewers: [hmId] });

    // E14-REQ-30 / 31: the hiring manager's Needs you.
    await hm.goto("/");
    // Today's interviews lead the page as slim lines; the later ones are in the week card, and none is listed twice.
    const rows = hm.getByTestId("interview-this-week");
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText(RAE.name);
    const raeToday = churchDay(soon) === churchDay(new Date());
    await expect(hm.getByTestId("interview-this-week-when").first()).toContainText(raeToday ? "Today" : "Tomorrow");
    await expect(hm.getByTestId("interview-this-week-meet").first()).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    if (raeToday) await expect(hm.getByTestId("interviews-today")).toContainText(RAE.name);
    await expect(hm.getByTestId("calendar-reconnect-alert")).toHaveCount(0);
    const changes = hm.getByTestId("interview-changes");
    await expect(changes.getByTestId("interview-change")).toHaveCount(2);
    await expect(changes.getByTestId("interview-change-what").first()).toContainText("Moved to");
    await expect(changes.getByTestId("interview-change-what").nth(1)).toContainText("Cancelled in Google");
    await expectNoSeriousA11yIssues(hm);

    await changes.getByTestId("interview-change-tell").first().click();
    await expect(hm.getByTestId("send-message-dialog")).toBeVisible();
    await hm.keyboard.press("Escape");
    await hm.goto("/");
    await hm.getByTestId("interview-alert-dismiss").first().click();
    await expect(hm.getByTestId("interview-change")).toHaveCount(1);

    // The calendar needs reconnecting.
    await pool.query(
      `INSERT INTO calendar_connection (id, provider, google_email, scopes, refresh_token_sealed, status, reconnect_needed_at, connected_by, connected_at) VALUES ($1, 'google', 'cal@gmail.example', 'x', $2, 'reconnect_needed', now(), $3, now())`,
      [uuidv7(), Buffer.from("x"), hmId],
    );
    await hm.goto("/");
    await expect(hm.getByTestId("calendar-reconnect-alert")).toContainText("Calendar needs reconnecting");
    await expect(hm.getByTestId("calendar-reconnect-alert").getByRole("link")).toHaveAttribute("href", "/settings/calendar");

    // Interviews only: no candidate needs the manager (all rated), the card still shows and the empty message does not.
    await pool.query(`UPDATE application SET rating = 'strong' WHERE id = ANY($1)`, [[quinn, rae, sam]]);
    await hm.goto("/");
    await expect(hm.getByTestId("interview-this-week").first()).toBeVisible();
    await expect(hm.getByText("Nothing needs you right now")).toHaveCount(0);
    await pool.query(`UPDATE application SET rating = NULL WHERE id = ANY($1)`, [[quinn, rae, sam]]);

    // E14-REQ-30: an interviewer's Roles page shows only theirs; another interviewer sees theirs.
    const ivy = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    await signIn(ivy, IVY_EMAIL);
    await ivy.goto("/roles");
    await expect(ivy.getByTestId("interviews-this-week").getByTestId("interview-this-week")).toHaveCount(1);
    await expect(ivy.getByTestId("interviews-this-week")).toContainText(QUINN.name);
    await expect(ivy.getByTestId("interviews-this-week")).not.toContainText(RAE.name);
    await expectNoSeriousA11yIssues(ivy);
    await ivy.getByTestId("interview-this-week").getByRole("link", { name: QUINN.name }).click();
    await expect(ivy.getByRole("heading", { name: QUINN.name, level: 1 })).toBeVisible();

    // E14-REQ-33: the candidate's own page, in two time zones.
    async function applicantPage(timezoneId: string) {
      const before = (await emailsTo(QUINN.email)).length;
      const context = await browser.newContext({ timezoneId, viewport: { width: 390, height: 800 } });
      const page = await context.newPage();
      await page.goto("/my");
      await page.getByLabel("Email address").fill(QUINN.email);
      await page.getByRole("button", { name: "Email me my link again" }).click();
      await expect.poll(async () => (await emailsTo(QUINN.email)).length).toBeGreaterThan(before);
      const link = (await emailsTo(QUINN.email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}/)![0];
      await page.goto(link);
      await expect(page).toHaveURL(/\/my$/);
      return { page, context };
    }
    const eastern = await applicantPage("America/New_York");
    const card = eastern.page.getByTestId("applicant-interview");
    await expect(card).toContainText("Your interview");
    await expect(card).toContainText("Central Time");
    await expect(card).toContainText("Ivo");
    await expect(card).toContainText("Bring a sample set list.");
    await expect(card.getByRole("link", { name: /Join with Google Meet/ })).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    await expect(eastern.page.getByTestId("applicant-interview-local")).toContainText("Your time:");
    await expect(eastern.page.getByTestId("applicant-interview-local")).toContainText(/E[SD]T/);
    await expect(card).not.toContainText(HM_EMAIL);
    await expectNoSeriousA11yIssues(eastern.page);
    const download = await eastern.page.request.get(`/my/interview/${quinnInterview}/ics`);
    expect(download.status()).toBe(200);
    expect(download.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
    const ics = await download.text();
    expect(ics).toContain("METHOD:PUBLISH");
    expect(ics).toContain(`UID:${quinnInterview}@google.com`);
    expect(ics).not.toContain("ATTENDEE");
    // Another application's interview is not theirs.
    const raeInterview = (await pool.query<{ id: string }>(`SELECT id FROM interview WHERE application_id = $1`, [rae])).rows[0].id;
    expect((await eastern.page.request.get(`/my/interview/${raeInterview}/ics`)).status()).toBe(404);
    await eastern.context.close();

    const central = await applicantPage("America/Chicago");
    await expect(central.page.getByTestId("applicant-interview")).toContainText("Central Time");
    await expect(central.page.getByTestId("applicant-interview-local")).toHaveCount(0);
    await central.context.close();

    // A cancelled interview shows as Cancelled with no Add to calendar.
    await pool.query(`UPDATE interview SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [quinnInterview]);
    const after = await applicantPage("America/Chicago");
    await expect(after.page.getByTestId("applicant-interview-status")).toHaveText("Cancelled");
    await expect(after.page.getByTestId("applicant-interview-ics")).toHaveCount(0);
    await after.context.close();
  } finally {
    await pool.end();
  }
});
