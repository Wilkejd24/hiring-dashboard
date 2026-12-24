import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 6.6 (E06-REQ-02, 06, 07, 09, 15): the profile's Records card shows a
 * purge date or "On legal hold"; the hiring manager places a candidate hold
 * and a role hold with a reason; /records shows the period (pending the
 * lawyer), the purge start, the holds and the due list; an interviewer is
 * refused /records and the refusal is recorded.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "rhea.records@example.org";
const INTERVIEWER_EMAIL = "ivan.records@example.org";
const ROLE = "Records Organist";
const PURGE_START = new Date("2027-02-01T00:00:00Z");

type Captured = { to: string; text: string };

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

async function addCandidate(hm: Page, roleUrl: string, name: string, email: string) {
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Email address").fill(email);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name, level: 1 })).toBeVisible();
  return hm.url();
}

/** Story 8: the Records card opens from ⋯ More → Records and legal hold. */
async function openRecords(page: Page) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Records and legal hold" }).click();
}

test("hiring manager sees purge dates, places and releases holds, and reviews /records; an interviewer is refused", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    for (const [name, email, appRole] of [
      ["Rhea Records", HM_EMAIL, "hiring_manager"],
      ["Ivan Records", INTERVIEWER_EMAIL, "interviewer"],
    ]) {
      await pool.query(
        `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`,
        [uuidv7(), name, email, appRole],
      );
    }

    const hmContext = await browser.newContext();
    const hm = await hmContext.newPage();
    await signIn(hm, HM_EMAIL);
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/setup$/);
    const roleUrl = hm.url().replace(/\/setup$/, "");
    const roleId = roleUrl.split("/").at(-1)!;
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

    const samUrl = await addCandidate(hm, roleUrl, "Sam Records", "sam.records@example.org");
    // E06-REQ-05: no outcome yet → no purge date.
    await openRecords(hm);
    await expect(hm.getByTestId("records-status")).toHaveText("No purge date: no decision yet");
    const kimUrl = await addCandidate(hm, roleUrl, "Kim Records", "kim.records@example.org");

    // The role was closed a year ago (seeded): both applications decided, the clock started then.
    await pool.query(
      `UPDATE application SET outcome = 'declined', outcome_reason = 'Position filled.', decided_at = '2025-11-01T00:00:00Z' WHERE role_id = $1`,
      [roleId],
    );
    await pool.query(`UPDATE role SET status = 'closed', closed_at = '2025-11-01T00:00:00Z', attachment_count = 0 WHERE id = $1`, [roleId]);

    // E06-REQ-06: the purge date is floored at the purge start.
    await hm.goto(kimUrl);
    await openRecords(hm);
    await expect(hm.getByTestId("records-status")).toHaveText("Kept until Feb 1, 2027");

    // E06-REQ-07, 10: a candidate hold with a reason.
    await hm.goto(samUrl);
    await openRecords(hm);
    const card = hm.getByTestId("records-card");
    await card.getByRole("button", { name: "Place legal hold…" }).click();
    const dialog = hm.getByTestId("place-hold-dialog");
    await expect(dialog.getByRole("button", { name: "Place hold" })).toBeDisabled();
    await dialog.getByLabel("Reason").fill("Attorney letter received Dec 1.");
    await dialog.getByRole("button", { name: "Place hold" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Legal hold placed.");
    await expect(card.getByTestId("records-status")).toHaveText("On legal hold");
    await expect(card.getByTestId("records-hold-reason")).toHaveText("Attorney letter received Dec 1.");

    // A role hold from the Setup tab.
    await hm.goto(`${roleUrl}/setup?step=5`);
    const roleRecords = hm.getByTestId("role-records");
    await roleRecords.getByRole("button", { name: "Place legal hold…" }).click();
    await hm.getByTestId("place-hold-dialog").getByLabel("Reason").fill("Board review of this search.");
    await hm.getByTestId("place-hold-dialog").getByRole("button", { name: "Place hold" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Legal hold placed.");
    await expect(roleRecords.getByTestId("role-hold-status")).toContainText("On legal hold");

    // E06-REQ-02, 15: /records from the nav.
    await hm.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true }).click();
    await hm.getByRole("main").getByRole("link", { name: /^Records and holds/ }).click();
    await expect(hm).toHaveURL(/\/settings\/records$/);
    await expect(hm.getByTestId("retention-period")).toHaveText("1 year — pending confirmation by the church's employment lawyer");
    await expect(hm.getByTestId("purge-starts-on")).toHaveText("Feb 1, 2027");
    // Story 6.7: no purge has run on a fresh database, and no file is waiting to be deleted.
    await expect(hm.getByTestId("last-purge")).toHaveText("Not run yet. The purge runs once a day.");
    await expect(hm.getByTestId("files-pending")).toHaveText("0");
    const holds = hm.getByTestId("hold-row");
    await expect(holds).toHaveCount(2);
    await expect(hm.getByTestId("active-holds")).toContainText("Sam Records");
    await expect(hm.getByTestId("active-holds")).toContainText("Attorney letter received Dec 1.");
    await expect(hm.getByTestId("active-holds")).toContainText(ROLE);
    // E07-REQ-106: a candidate hold links to the candidate's newest application, a role hold to the role.
    await expect(holds.filter({ hasText: "Sam Records" }).getByRole("link", { name: "Sam Records" })).toHaveAttribute("href", /\/roles\/[0-9a-f-]+\/applications\/[0-9a-f-]+$/);
    await expect(holds.filter({ hasText: ROLE }).getByRole("link", { name: ROLE })).toHaveAttribute("href", new RegExp(`/roles/${roleId}$`));
    // Both applications are held (role hold), so nothing of this role is due.
    await expect(hm.getByTestId("due-list")).not.toContainText("Kim Records");

    // E06-REQ-09: release the role hold; Kim becomes due once the purge start is within 30 days.
    await holds.filter({ hasText: ROLE }).getByRole("button", { name: "Release hold…" }).click();
    await hm.getByTestId("release-hold-dialog").getByRole("button", { name: "Release hold" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Legal hold released.");
    await expect(holds).toHaveCount(1);
    const dueSoon = PURGE_START.getTime() - Date.now() <= 30 * 24 * 60 * 60 * 1000;
    const due = hm.getByTestId("due-list");
    if (dueSoon) {
      await expect(due.getByTestId("due-row").filter({ hasText: "Kim Records" })).toContainText("Feb 1, 2027");
    } else {
      await expect(due).not.toContainText("Kim Records");
    }
    await expect(due).not.toContainText("Sam Records");
    const released = await pool.query(`SELECT released_at, released_by FROM legal_hold WHERE role_id = $1`, [roleId]);
    expect(released.rows[0].released_at).not.toBeNull();

    // An interviewer sees "On legal hold" but no reason and no hold buttons, and is refused /records.
    const ivContext = await browser.newContext();
    const iv = await ivContext.newPage();
    await signIn(iv, INTERVIEWER_EMAIL);
    await expect(iv.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
    await iv.goto(samUrl);
    // E07-REQ-13: the interviewer's More menu has no records, hold or export item.
    await iv.getByRole("button", { name: "More", exact: true }).click();
    await expect(iv.getByRole("menuitem", { name: /Records|legal hold|Download/ })).toHaveCount(0);
    await expect(iv.getByRole("button", { name: /legal hold|Release/ })).toHaveCount(0);
    await iv.goto("/records");
    await expect(iv.getByTestId("refused")).toBeVisible();
    const refused = await pool.query(
      `SELECT 1 FROM audit_event e JOIN "user" u ON u.id = e.actor_user_id WHERE u.email = $1 AND e.action = 'records.viewed' AND e.outcome = 'refused'`,
      [INTERVIEWER_EMAIL],
    );
    expect(refused.rowCount).toBe(1);
    await ivContext.close();
    await hmContext.close();
  } finally {
    await pool.end();
  }
});
