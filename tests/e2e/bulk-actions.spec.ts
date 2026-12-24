import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 16.4: move, send and decline on several ticked candidates; a phone gets one Actions button. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "bo.bulk@example.org";
const HM_NAME = "Bo Bulk";
const ROLE = "Bulk Facilities Lead";

type Captured = { to: string; subject: string; text: string; html: string; replyTo?: string; idempotencyKey?: string };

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function addCandidate(page: Page, name: string, email?: string) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  if (email) await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

async function tick(page: Page, ...names: string[]) {
  for (const name of names) await page.getByRole("checkbox", { name: `Select ${name}` }).check();
}

test("several candidates are moved, messaged one by one and declined, with refusals named", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");

    const page = await (await browser.newContext()).newPage();
    await signIn(page, HM_EMAIL);
    await page.getByRole("button", { name: "+ New role" }).click();
    await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/setup$/);
    const roleUrl = page.url().replace(/\/setup$/, "");
    await page.getByRole("button", { name: "Role menu" }).click();
    await page.getByRole("menuitem", { name: "Open role…" }).click();
    await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(page.getByTestId("role-status").first()).toHaveText("Open");
    for (const [name, email] of [["Ann Bulk", "ann.bulk@example.org"], ["Ben Bulk", "ben.bulk@example.org"], ["Cal Bulk", undefined]] as const) {
      await page.goto(roleUrl);
      await addCandidate(page, name, email);
    }
    await page.goto(roleUrl);

    // Move Ann alone, then all three: Ann is already there, the other two move.
    await tick(page, "Ann Bulk");
    await page.getByTestId("selection-move").click();
    const move = page.getByTestId("bulk-move-dialog");
    const second = await move.getByLabel("Stage").locator("option").nth(2).textContent();
    await move.getByLabel("Stage").selectOption({ label: second! });
    await move.getByRole("button", { name: "Move 1" }).click();
    await expect(move.getByTestId("bulk-done")).toContainText("Ann Bulk");
    await move.getByRole("button", { name: "Close" }).click();
    await tick(page, "Ann Bulk", "Ben Bulk", "Cal Bulk");
    await page.getByTestId("selection-move").click();
    await move.getByLabel("Stage").selectOption({ label: second! });
    await move.getByRole("button", { name: "Move 3" }).click();
    await expect(move.getByTestId("bulk-refused")).toContainText("Ann Bulk");
    await expect(move.getByTestId("bulk-refused")).toContainText("already in");
    await expect(move.getByTestId("bulk-done")).toContainText("Ben Bulk");
    await expect(move.getByTestId("bulk-done")).toContainText("Cal Bulk");
    await move.getByRole("button", { name: "Close" }).click();
    // The refused one stays ticked.
    await expect(page.getByTestId("selection-count")).toHaveText("1 selected");

    // Send: one message each, Cal skipped for want of an email, then all cancelled inside the window.
    await tick(page, "Ben Bulk", "Cal Bulk");
    await page.getByTestId("selection-send").click();
    const send = page.getByTestId("bulk-send-dialog");
    await expect(send.getByTestId("bulk-no-email")).toContainText("Cal Bulk");
    const template = await send.getByLabel("Template").locator("option").nth(1).textContent();
    await send.getByLabel("Template").selectOption({ label: template! });
    await expect(send.getByTestId("bulk-preview")).toContainText("Ann");
    await send.getByRole("button", { name: "Send 2 messages" }).click();
    await expect(send.getByTestId("bulk-refused")).toContainText("Cal Bulk");
    const rows = await pool.query(`SELECT to_email, status::text AS status FROM message ORDER BY to_email`);
    expect(rows.rows).toEqual([
      { to_email: "ann.bulk@example.org", status: "scheduled" },
      { to_email: "ben.bulk@example.org", status: "scheduled" },
    ]);
    await send.getByRole("button", { name: "Cancel these messages" }).click();
    await expect(send.getByTestId("bulk-cancelled")).toHaveText("2 messages cancelled.");
    await send.getByRole("button", { name: "Close" }).click();

    // Phone: one Actions button, a sheet, and Decline with names and a reason. No email goes.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Clear" }).click();
    // Story 17.1: on a phone the tick boxes show after Select.
    await expect(page.getByRole("checkbox", { name: "Select Ben Bulk" })).toBeHidden();
    await page.getByTestId("select-toggle").click();
    await tick(page, "Ben Bulk", "Cal Bulk");
    await expect(page.getByTestId("selection-decline")).toBeHidden();
    expect((await page.getByTestId("selection-bar").boundingBox())!.height).toBeLessThanOrEqual(64);
    await page.getByTestId("selection-actions").click();
    await page.getByTestId("sheet-decline").click();
    const decline = page.getByTestId("bulk-decline-dialog");
    await expect(decline.getByTestId("bulk-names")).toContainText("Ben Bulk");
    await decline.getByLabel("Reason").fill("The role was filled from within.");
    await decline.getByRole("button", { name: "Decline 2" }).click();
    await expect(decline.getByTestId("bulk-done")).toContainText("Cal Bulk");
    await expect(decline.getByRole("link", { name: "Send decision messages" })).toBeVisible();
    const after = await pool.query(`SELECT count(*)::int AS n FROM application WHERE outcome = 'declined'`);
    expect(after.rows[0].n).toBe(2);
    expect((await pool.query(`SELECT count(*)::int AS n FROM message`)).rows[0].n).toBe(2);
    expect(await emailsTo("ben.bulk@example.org")).toHaveLength(0);
  } finally {
    await pool.end();
  }
});
