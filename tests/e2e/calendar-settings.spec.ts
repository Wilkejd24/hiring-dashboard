import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_GOOGLE_FAKE_FILE, E2E_SERVER_LOG } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Epic 14, story 14.1 (E14-REQ-01..08): Settings > Calendar with the fake Google
 * (GOOGLE_CALENDAR_TRANSPORT=fake). Connect, settings, Reconnect, Disconnect and
 * who may; nothing here reaches Google, and no fake token may appear in the
 * server log or an audit row.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hannah.calendar@example.org";
const HM2_EMAIL = "hector.calendar@example.org";
const IAN_EMAIL = "ian.calendar@example.org";
const FAKE_EMAIL = "calendar.fake@example.org";
const FAKE_SECRETS = ["fake-refresh-token", "fake-access-token", "fake-code", "fake-signature", "e2e-google-client-secret"];

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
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
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function resetFake(state: Record<string, unknown> = {}) {
  await mkdir(dirname(E2E_GOOGLE_FAKE_FILE), { recursive: true });
  await rm(E2E_GOOGLE_FAKE_FILE, { force: true });
  if (Object.keys(state).length > 0) await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify(state));
}

test("the hiring manager connects, sets hours, reconnects; only the connector or an admin disconnects; an interviewer is refused; no token is logged", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await resetFake();

  // The first link request creates the admin only while there are no users (see roles.spec.ts).
  if ((await pool.query(`SELECT 1 FROM "user"`)).rowCount === 0) {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  }
  await addUser(pool, HM_EMAIL, "Hannah Calendar", "hiring_manager");
  await addUser(pool, HM2_EMAIL, "Hector Calendar", "hiring_manager");
  await addUser(pool, IAN_EMAIL, "Ian Interviewer", "interviewer");
  await pool.query(`DELETE FROM calendar_connection`);

  // E14-REQ-01: an interviewer sees Not allowed, and the refusal is recorded.
  const ian = await (await browser.newContext()).newPage();
  await signIn(ian, IAN_EMAIL);
  await ian.goto("/settings/calendar");
  await expect(ian.getByTestId("refused")).toBeVisible();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM audit_event WHERE action = 'calendar.viewed' AND outcome = 'refused'`)).rowCount).toBeGreaterThan(0);

  // The tab sits right after Message templates.
  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.goto("/settings");
  await expect(hm.getByRole("main").getByRole("link", { name: /^Calendar/ })).toContainText("Not connected");
  await hm.getByRole("main").getByRole("link", { name: /^Calendar/ }).click();
  await expect(hm).toHaveURL(/\/settings\/calendar$/);
  await expect(hm.getByRole("heading", { name: "Calendar", level: 2 })).toBeVisible();
  await expect(hm.getByRole("navigation", { name: "Hiring settings" }).getByRole("link", { name: "Calendar" })).toHaveAttribute("aria-current", "page");

  // Not connected; the form shows the defaults, as Central Time.
  const connection = hm.getByTestId("calendar-connection");
  await expect(connection).toContainText("Not connected");
  await expect(hm.getByText("Times are Central Time")).toBeVisible();
  await expect(hm.getByLabel("Monday start")).toHaveValue("09:00");
  await expect(hm.getByLabel("Friday end")).toHaveValue("17:00");
  await expect(hm.getByLabel("Saturday", { exact: true })).not.toBeChecked();
  await expect(hm.getByLabel("Interview length (minutes)")).toHaveValue("60");
  await expect(hm.getByLabel("Buffer before and after (minutes)")).toHaveValue("15");
  await expect(hm.getByLabel("Minimum notice (hours)")).toHaveValue("24");
  await expect(hm.getByLabel("How far ahead to offer times (days)")).toHaveValue("14");
  await expect(hm.getByLabel("Offer a time every")).toHaveValue("30");
  await expectNoSeriousA11yIssues(hm);

  // E14-REQ-06: bad input gets one message per field and nothing is saved.
  await hm.getByLabel("Tuesday start").fill("17:00");
  await hm.getByLabel("Tuesday end").fill("09:00");
  await hm.getByLabel("Buffer before and after (minutes)").fill("200");
  await hm.getByLabel("Offer a time every").selectOption("15");
  await hm.getByRole("button", { name: "Save settings" }).click();
  await expect(hm.getByText("The start must be before the end.")).toBeVisible();
  await expect(hm.getByText("Enter a whole number from 0 to 120 minutes.")).toBeVisible();
  expect((await pool.query(`SELECT 1 FROM scheduling_settings`)).rowCount).toBe(0);
  await expectNoSeriousA11yIssues(hm);
  // Fixed, it saves.
  await hm.getByLabel("Tuesday start").fill("10:00");
  await hm.getByLabel("Tuesday end").fill("17:00");
  await hm.getByLabel("Buffer before and after (minutes)").fill("20");
  await hm.getByLabel("Saturday", { exact: true }).check();
  await hm.getByLabel("Saturday start").fill("10:00");
  await hm.getByLabel("Saturday end").fill("12:00");
  await hm.getByRole("button", { name: "Save settings" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Settings saved");
  await hm.reload();
  await expect(hm.getByLabel("Tuesday start")).toHaveValue("10:00");
  await expect(hm.getByLabel("Saturday start")).toHaveValue("10:00");
  await expect(hm.getByLabel("Buffer before and after (minutes)")).toHaveValue("20");
  await expect(hm.getByLabel("Offer a time every")).toHaveValue("15");
  const changed = await pool.query<{ details: { fields: string[] } }>(`SELECT details FROM audit_event WHERE action = 'scheduling_settings.changed' ORDER BY occurred_at DESC LIMIT 1`);
  expect(changed.rows[0].details.fields.sort()).toEqual(["buffer_minutes", "slot_step_minutes", "working_hours.sat", "working_hours.tue"]);

  // E14-REQ-02, 03: Connect goes through the fake and comes back connected.
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm).toHaveURL(/\/settings\/calendar\?notice=connected$/);
  await expect(hm.getByTestId("calendar-notice")).toHaveText("Calendar connected");
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_EMAIL} by Hannah Calendar since`);
  await expect(connection.getByRole("button", { name: "Connect Google Calendar" })).toHaveCount(0);
  await expect(connection.getByRole("button", { name: "Disconnect", exact: true })).toBeVisible();
  const stored = await pool.query(`SELECT google_email, status, status = 'connected' AS ok, position('fake-refresh'::bytea in refresh_token_sealed) AS found FROM calendar_connection`);
  expect(stored.rows).toEqual([{ google_email: FAKE_EMAIL, status: "connected", ok: true, found: 0 }]);
  await expectNoSeriousA11yIssues(hm);

  // Phone width: no sideways scrolling.
  await hm.setViewportSize({ width: 390, height: 800 });
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await hm.setViewportSize({ width: 1280, height: 800 });

  // E14-REQ-05: another hiring manager sees no Disconnect; an admin does.
  const hm2 = await (await browser.newContext()).newPage();
  await signIn(hm2, HM2_EMAIL);
  await hm2.goto("/settings/calendar");
  await expect(hm2.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_EMAIL} by Hannah Calendar`);
  await expect(hm2.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto("/settings/calendar");
  await expect(admin.getByRole("button", { name: "Disconnect", exact: true })).toBeVisible();

  // E14-REQ-04: when Google stops accepting the token the tab says Reconnect needed; Reconnect runs the flow again.
  await pool.query(`UPDATE calendar_connection SET status = 'reconnect_needed', reconnect_needed_at = now()`);
  await hm.reload();
  await expect(connection).toContainText("Reconnect needed");
  await expect(connection.getByRole("button", { name: "Connect Google Calendar" })).toHaveCount(0);
  await expectNoSeriousA11yIssues(hm);
  await hm.getByRole("button", { name: "Reconnect" }).click();
  await expect(hm).toHaveURL(/\/settings\/calendar\?notice=connected$/);
  await expect(connection).toContainText("Connected");
  await expect(connection).not.toContainText("Reconnect needed");
  expect((await pool.query(`SELECT 1 FROM audit_event WHERE action = 'calendar.reconnected'`)).rowCount).toBe(1);

  // A cancelled connection (Google's access_denied) stores nothing and says so.
  await admin.goto("/settings/calendar?notice=cancelled");
  await expect(admin.getByTestId("calendar-notice")).toHaveText("Connection cancelled");

  // Disconnect asks first, then forgets the connection.
  await hm.getByRole("button", { name: "Disconnect", exact: true }).click();
  const dialog = hm.getByTestId("disconnect-calendar-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep connected" }).click();
  await expect(dialog).toBeHidden();
  expect((await pool.query(`SELECT 1 FROM calendar_connection`)).rowCount).toBe(1);
  await hm.getByRole("button", { name: "Disconnect", exact: true }).click();
  await dialog.getByRole("button", { name: "Disconnect calendar" }).click();
  await expect(connection).toContainText("Not connected");
  await expect(hm.getByTestId("saved-message")).toHaveText("Calendar disconnected");
  expect((await pool.query(`SELECT 1 FROM calendar_connection`)).rowCount).toBe(0);
  const fake = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8")) as { calls: { path: string; body: Record<string, unknown> | null }[] };
  expect(fake.calls.filter((c) => c.path === "/revoke")).toEqual([expect.objectContaining({ body: { token: "[token]" } })]);

  // E14-REQ-08, INV-9, INV-10: nothing from Google is in an audit row or in the server's log.
  const audit = await pool.query<{ action: string; details: string }>(`SELECT action, details::text FROM audit_event WHERE action LIKE 'calendar.%' OR action LIKE 'scheduling_settings.%'`);
  expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["calendar.connected", "calendar.reconnected", "calendar.disconnected", "scheduling_settings.changed"]));
  const everything = JSON.stringify(audit.rows);
  for (const secret of [...FAKE_SECRETS, FAKE_EMAIL]) expect(everything).not.toContain(secret);
  const log = await readFile(E2E_SERVER_LOG, "utf8").catch(() => "");
  for (const secret of [...FAKE_SECRETS, FAKE_EMAIL]) expect(log).not.toContain(secret);

  await pool.end();
});
