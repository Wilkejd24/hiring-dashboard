import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab } from "./profile-tabs";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "hana.manager@example.org";
const HM_NAME = "Hana Manager";
const CHAD_EMAIL = "chad.interviewer@example.org";
const CHAD_NAME = "Chad Interviewer";
const SAM_EMAIL = "sam.rivera@example.org";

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

/** Signs in through the emailed (captured) link; retries a rate-limited open. */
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

/**
 * Adds a staff user straight to the database. This spec never signs in as the
 * admin, so the other specs keep the admin's sign-in rate limit and log to themselves.
 */
async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function addCandidate(page: Page, fields: { name: string; email?: string; source?: string }) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await expect(dialog.getByRole("heading", { name: "Add a candidate to Youth Pastor" })).toBeVisible();
  await dialog.getByLabel("Name").fill(fields.name);
  if (fields.email) await dialog.getByLabel("Email address").fill(fields.email);
  if (fields.source) await dialog.getByLabel("Source").fill(fields.source);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
}

test("hiring manager opens a role, adds candidates and fills it; an interviewer only reads", async ({ browser }) => {
  test.setTimeout(240_000);

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // The first link request creates the admin (E01-REQ-07) only while there are no
  // users; request one (without opening it) before adding users here.
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect
    .poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount)
    .toBe(1);
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, CHAD_EMAIL, CHAD_NAME, "interviewer");

  // The hiring manager lands on the roles home (Roles link in the header).
  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  await expect(hm.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  await expect(hm.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Roles" })).toBeVisible();
  await expect(hm.getByTestId("app-role")).toHaveText("Hiring manager");

  // E02-REQ-01, 02, 04: a new Draft role with its flag opens on its Setup tab.
  await hm.getByRole("button", { name: "+ New role" }).click();
  const newRole = hm.getByTestId("new-role-dialog");
  await newRole.getByRole("button", { name: "Create draft" }).click();
  await expect(newRole.getByText("Enter a title.")).toBeVisible();
  await newRole.getByLabel("Title").fill("Youth Pastor");
  await expect(newRole.getByLabel("Ministerial")).toHaveCount(0);
  await newRole.getByLabel("Works with minors").check();
  await newRole.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await expect(hm.getByRole("heading", { name: "Youth Pastor", level: 1 })).toBeVisible();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Draft");
  await expect(hm.getByText("Works with minors", { exact: true }).first()).toBeVisible();
  // Story 21: the stage editor is step 3 of Setup.
  await hm.goto(`${roleUrl}/setup?step=3`);
  await expect(hm.getByTestId("stage-row")).toHaveCount(6);

  // E02-REQ-05: a Draft rename saves at once.
  const interview = hm.getByLabel("Stage 2 name");
  await interview.fill("First interview");
  await interview.press("Enter");
  await expect(hm.getByText("Stages saved.")).toBeVisible();
  await hm.reload();
  await expect(hm.getByLabel("Stage 2 name")).toHaveValue("First interview");

  // E02-REQ-06: open the role (version 1 locks).
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await expect(hm.getByText("Opening saves these stages as setup version 1.")).toBeVisible();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

  // E02-REQ-10, 11, 12: add Sam by hand; the profile opens at the first stage, marked Added.
  await hm.getByRole("link", { name: "Candidates" }).click();
  await expect(hm.getByTestId("no-candidates")).toBeVisible();
  await addCandidate(hm, { name: "Sam Rivera", email: SAM_EMAIL, source: "Referral" });
  await expect(hm).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  const samUrl = hm.url();
  await expect(hm.getByRole("heading", { name: "Sam Rivera", level: 1 })).toBeVisible();
  await expect(hm.getByTestId("profile-stage")).toHaveText("Applied");
  await expect(hm.getByTestId("origin-badge")).toHaveText("Added");
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await expect(hm.getByTestId("profile-version")).toContainText("Setup version 1");
  await hm.keyboard.press("Escape");
  await openTab(hm, "Application");
  await expect(hm.getByTestId("details-card")).toContainText("Referral");

  // E02-REQ-15: a candidate with no email gets the warning and the list marker.
  await hm.goto(roleUrl);
  await addCandidate(hm, { name: "Jordan Park" });
  await expect(hm.getByRole("heading", { name: "Jordan Park", level: 1 })).toBeVisible();
  const jordanUrl = hm.url();
  await expect(hm.getByTestId("no-email-warning")).toContainText("No email address. Jordan can't get messages");
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("candidate-row")).toHaveCount(2);
  await expect(hm.getByTestId("candidate-row").filter({ hasText: "Jordan Park" }).getByTestId("no-email-marker")).toBeVisible();
  await expect(hm.getByTestId("candidate-row").filter({ hasText: "Sam Rivera" }).getByTestId("no-email-marker")).toHaveCount(0);

  // Story 7.5 (E07-REQ-68): both new candidates carry a New chip, and the Needs you filter lists them.
  await expect(hm.getByTestId("candidate-row").filter({ hasText: "Sam Rivera" }).getByTestId("needs-you-chip")).toHaveText("New");
  await hm.getByTestId("needs-you-filter").click();
  await expect(hm.getByTestId("candidate-row")).toHaveCount(2);
  await hm.goto(roleUrl);

  // Story 7.4 (E07-REQ-70, 72, 73): one Showing menu; optional columns are remembered; no sideways scroll at 390px.
  await hm.getByTestId("showing-summary").click();
  await hm.getByTestId("stage-chip").filter({ hasText: "Committee review" }).click();
  await expect(hm.getByTestId("candidate-row")).toHaveCount(0);
  await expect(hm.getByTestId("showing-menu")).not.toHaveAttribute("open");
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("document-count").first()).toBeHidden();
  await hm.getByTestId("columns-menu").click();
  await hm.getByLabel("Docs").check();
  await expect(hm.getByTestId("document-count").first()).toBeVisible();
  await hm.reload();
  await expect(hm.getByTestId("document-count").first()).toBeVisible();
  await hm.setViewportSize({ width: 390, height: 844 });
  await expect(hm.getByTestId("document-count").first()).toBeHidden();
  expect(await hm.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await hm.setViewportSize({ width: 1280, height: 800 });

  // E02-REQ-40: Sam again in the same role opens Sam's application with the message.
  await addCandidate(hm, { name: "Sam R.", email: "SAM.RIVERA@example.org" });
  await expect(hm).toHaveURL(new RegExp(`${samUrl.split("/").pop()}\\?notice=duplicate$`));
  await expect(hm.getByTestId("duplicate-notice")).toHaveText("Sam Rivera already has an application for Youth Pastor.");
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("candidate-row")).toHaveCount(2);

  // E02-REQ-51, 52: Add email address; another applicant's address is refused by name; the warning goes.
  await hm.goto(jordanUrl);
  await hm.getByRole("button", { name: "Add email address" }).click();
  const edit = hm.getByTestId("edit-details-dialog");
  await edit.getByLabel("Email address").fill(SAM_EMAIL);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByRole("alert")).toContainText("This email address belongs to Sam Rivera.");
  await expect(edit.getByRole("link", { name: "Sam Rivera" })).toBeVisible();
  await edit.getByLabel("Email address").fill("jordan.park@example.org");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(hm.getByTestId("no-email-warning")).toHaveCount(0);
  await openTab(hm, "Application");
  await expect(hm.getByTestId("details-email")).toHaveText("jordan.park@example.org");

  // E02-REQ-08: past Draft, a stage change waits for Save stages and makes version 2.
  await hm.goto(`${roleUrl}/setup?step=3`);
  await hm.getByRole("button", { name: "+ Add stage" }).click();
  await hm.getByLabel("Stage 7 name").fill("Reference check");
  await expect(hm.getByTestId("version-banner")).toContainText("Saving creates setup version 2. The 2 candidates already in this role keep version 1.");
  await hm.getByRole("button", { name: "Save stages" }).click();
  await expect(hm.getByText("Saved as setup version 2.")).toBeVisible();
  await expect(hm.getByTestId("setup-version")).toContainText("Setup version 2");

  // E02-REQ-41, 49, OKR-3: Mark filled needs the count and, with 2 open applications, one decline reason;
  // the summary on the role page says who and when; the count shows on the home row.
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Mark filled…" }).click();
  const closeOut = hm.getByTestId("status-dialog");
  await expect(closeOut.getByTestId("close-out-count")).toContainText("2 open applications will be declined with the reason below.");
  await closeOut.getByRole("button", { name: "Mark filled" }).click();
  await expect(closeOut.getByRole("alert")).toContainText("Enter how many documents were emailed");
  await closeOut.getByLabel("How many documents were emailed as attachments during this hire?").fill("2");
  await closeOut.getByRole("button", { name: "Mark filled" }).click();
  await expect(closeOut.getByRole("alert")).toContainText("Enter the reason the open applications are declined with.");
  await closeOut.getByLabel("Reason for declining the open applications").fill("Position filled.");
  await closeOut.getByRole("button", { name: "Mark filled" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Filled");
  await expect(hm.getByTestId("close-out-summary")).toHaveText(
    new RegExp(`^Filled [A-Z][a-z]{2} \\d{1,2}(, \\d{4})? by ${HM_NAME} · Emailed attachments during this hire: 2 · 2 open applications declined: “Position filled\\.”$`),
  );
  // A Filled role has no status changes, and no Import or Share (E07-REQ-75, 83): the menu keeps only Setup.
  await hm.getByRole("button", { name: "Role menu" }).click();
  await expect(hm.getByRole("menuitem")).toHaveText(["Setup"]);
  await hm.keyboard.press("Escape");
  await hm.goto("/roles");
  // Other specs (decisions.spec.ts) may fill roles of their own first: the count matches the group's rows.
  const endedSummary = hm.getByText(/^Filled and closed · \d+$/);
  const endedCount = Number((await endedSummary.textContent())!.match(/\d+$/)![0]);
  expect(endedCount).toBeGreaterThanOrEqual(1);
  await endedSummary.click();
  await expect(hm.locator("details").filter({ has: endedSummary }).getByTestId("role-row")).toHaveCount(endedCount);
  await expect(hm.getByTestId("role-row").filter({ hasText: "Youth Pastor" }).getByTestId("role-row-count")).toHaveText("Emailed attachments: 2");

  // E02-REQ-43: the interviewer reads the role, the list, Setup and the profile, with no controls.
  const chadContext = await browser.newContext();
  const chad = await chadContext.newPage();
  await signIn(chad, CHAD_EMAIL);
  await expect(chad.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  await expect(chad.getByRole("button", { name: "+ New role" })).toHaveCount(0);
  // E07-REQ-06, 07: /roles is the Roles list; the Roles link and a role's breadcrumb point there; no "Staff home" eyebrow.
  await chad.goto("/roles");
  await expect(chad.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  // The only role is Filled by now, so its row is inside the collapsed group.
  await chad.getByText(/^Filled and closed · \d+$/).click();
  await expect(chad.getByTestId("role-row").first()).toBeVisible();
  await expect(chad.getByText("Staff home")).toHaveCount(0);
  await expect(chad.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Roles" })).toHaveAttribute("href", "/roles");
  // Close-out declined both open applications; a Filled role opens on All (E07-REQ-74), so both show.
  await chad.goto(roleUrl);
  await expect(chad.getByTestId("candidate-row")).toHaveCount(2);
  await expect(chad.getByTestId("candidate-row").filter({ hasText: "Declined" })).toHaveCount(2);
  await expect(chad.getByRole("button", { name: "Role menu" })).toHaveCount(0);
  await expect(chad.getByRole("button", { name: "+ Add candidate" })).toHaveCount(0);
  await chad.goto(`${roleUrl}/setup`);
  await expect(chad.getByTestId("role-details-readonly")).toBeVisible();
  await expect(chad.getByRole("button", { name: "Save and continue" })).toHaveCount(0);
  await expect(chad.getByRole("button", { name: "Save and finish later" })).toHaveCount(0);
  await chad.goto(`${roleUrl}/setup?step=3`);
  await expect(chad.getByRole("button", { name: "+ Add stage" })).toHaveCount(0);
  await expect(chad.getByLabel("Stage 1 name")).toHaveCount(0);
  await expect(chad.getByTestId("stage-row").first()).toBeVisible();
  await chad.goto(samUrl);
  await expect(chad.getByRole("heading", { name: "Sam Rivera", level: 1 })).toBeVisible();
  await expect(chad.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // E02-REQ-42: each step is in the audit log (the admin's access log page reads the same table).
  const { rows } = await pool.query<{ action: string; outcome: string; name: string }>(
    `SELECT a.action, a.outcome, u.name FROM audit_event a JOIN "user" u ON u.id = a.actor_user_id
     WHERE u.email IN ($1, $2) ORDER BY a.occurred_at`,
    [HM_EMAIL, CHAD_EMAIL],
  );
  const hmActions = rows.filter((r) => r.name === HM_NAME && r.outcome === "allowed").map((r) => r.action);
  for (const name of [
    "role.listed",
    "role.created",
    "role.stages_changed",
    "role.status_changed",
    "role.viewed",
    "application.created",
    "application.viewed",
    "applicant.viewed",
    "applicant.updated",
  ]) {
    expect(hmActions, name).toContain(name);
  }
  expect(hmActions.filter((a) => a === "application.created")).toHaveLength(2);
  const chadActions = rows.filter((r) => r.name === CHAD_NAME).map((r) => `${r.action}:${r.outcome}`);
  expect(chadActions).toEqual(expect.arrayContaining(["role.listed:allowed", "role.viewed:allowed", "application.viewed:allowed"]));
  await pool.end();

  await chadContext.close();
  await hmContext.close();
});
