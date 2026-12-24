import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { sendHeldNow } from "./message-hold";
import { openTab } from "./profile-tabs";
import { recordHireDialog } from "./hired-dialog";

/**
 * Story 5.5, message-rule hardening (E05-REQ-42, 44, 45, 47, 48): a candidate
 * declined, told, reopened and hired counts as untold for the hire; with
 * "Welcome aboard" retired the Hired batch and the after-hire prompt start
 * empty; an unconfirmed decision can't be ticked in the batch; correcting a
 * logged contact shows in History. Email goes to the capture transport.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "rhea.rules@example.org";
// Unique names: other specs share the e2e database (records.spec adds "Ivan Interviewer").
const OTHER_HM_EMAIL = "hollis.otherhm.rules@example.org";
const OTHER_HM_NAME = "Hollis Otherhm";
const ROLE = "Worship Coordinator (rules)";
const WELCOME_ABOARD = "0193c000-0000-7000-8000-000000000005";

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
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

async function end(page: Page, menu: "Decline…" | "Record hire…", verb: "Decline" | "Record hire", opts: { batch?: boolean } = {}) {
  if (verb === "Record hire") {
    const hired = await recordHireDialog(page);
    await expect(hired).toBeHidden();
    await expect(page.getByTestId("profile-outcome")).toBeVisible();
    return;
  }
  await page.getByRole("button", { name: "Move ▾" }).click();
  await page.getByRole("menuitem", { name: menu, exact: true }).click();
  const dialog = page.getByTestId("move-dialog");
  await dialog.getByLabel("Reason").fill("Decided by the consistory");
  // Story 13: a decline offers to tell the candidate now (the default) or to leave them for the batch.
  if (opts.batch) await dialog.getByLabel("Add to the decision batch").check();
  await dialog.getByRole("button", { name: verb, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("profile-outcome")).toBeVisible();
}

test("reopened then hired is untold; no Welcome aboard starts empty; unconfirmed can't be ticked; a corrected contact shows in History", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });

  // The first link request creates the admin only while there are no users (see roles.spec.ts).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Rhea Rules", HM_EMAIL],
  );
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), OTHER_HM_NAME, OTHER_HM_EMAIL],
  );

  try {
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

    const raeUrl = await addCandidate(hm, roleUrl, "Rae Reopened", "rae.reopened.e2e@example.org");
    const solUrl = await addCandidate(hm, roleUrl, "Sol Unconfirmed", "sol.unconfirmed.e2e@example.org");
    const solId = solUrl.split("/").at(-1)!;

    // Rae: declined and told.
    await hm.goto(raeUrl);
    await end(hm, "Decline…", "Decline");
    await openTab(hm, "Activity");
    await sendHeldNow(hm.getByTestId("message"));

    // Reopened, then hired: the earlier decision message doesn't tell the hire, so the prompt shows.
    // E05-REQ-45: "Welcome aboard" retired: the prompt and the message start with no template, empty.
    await pool.query(`UPDATE message_template SET retired_at = now() WHERE id = $1`, [WELCOME_ABOARD]);
    await hm.getByRole("button", { name: "Reopen…" }).click();
    await hm.getByTestId("move-dialog").getByLabel("Reason").fill("Declined by mistake");
    await hm.getByTestId("move-dialog").getByRole("button", { name: "Reopen", exact: true }).click();
    await expect(hm.getByTestId("profile-outcome")).toHaveCount(0);
    await end(hm, "Record hire…", "Record hire");
    const prompt = hm.getByTestId("decision-prompt");
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText("There's no template for this decision, so the message opens empty for you to write.");
    await prompt.getByRole("button", { name: "Write decision message" }).click();
    const send = hm.getByTestId("send-message-dialog");
    await expect(send.getByLabel("Template")).toHaveValue("");
    await expect(send.getByLabel("Subject")).toHaveValue("");
    await expect(send.getByLabel("Message")).toHaveValue("");
    await expect(send.getByRole("radio", { name: "Decision" })).toBeChecked();
    await send.getByRole("button", { name: "Cancel" }).click();
    await expect(send).toBeHidden();

    // Sol: declined an hour ago; a decision message Sending for 11 minutes (not confirmed).
    await hm.goto(solUrl);
    await end(hm, "Decline…", "Decline", { batch: true });
    await pool.query(`UPDATE application SET decided_at = now() - interval '1 hour' WHERE id = $1`, [solId]);
    const stuck = uuidv7();
    await pool.query(
      `INSERT INTO message (id, application_id, kind, to_email, subject, body, status, attempts, idempotency_key, created_at, updated_at)
       VALUES ($1, $2, 'decision', 'sol.unconfirmed.e2e@example.org', 'Your application', 'Thank you.', 'sending', 1, $3, now() - interval '11 minutes', now() - interval '11 minutes')`,
      [stuck, solId, stuck],
    );

    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Mark filled…" }).click();
    const closeOut = hm.getByTestId("status-dialog");
    await closeOut.getByLabel("How many documents were emailed as attachments during this hire?").fill("0");
    await closeOut.getByRole("button", { name: "Mark filled" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Filled");

    // OKR-2, E05-REQ-42: Rae (hired after a Sent decline) and Sol (unconfirmed) are both untold.
    await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 0 of 2 told · 0 within 5 business days");
    await hm.getByTestId("send-decisions-link").click();
    await expect(hm.getByRole("heading", { name: "Send decision messages", level: 1 })).toBeVisible();

    // E05-REQ-44: Sol is listed without a tick and pointed to the profile.
    await expect(hm.getByRole("radio", { name: "Declined (1)" })).toBeChecked();
    const rows = hm.getByTestId("decision-recipient");
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText("Sol Unconfirmed");
    await expect(rows.nth(0).getByRole("checkbox")).toHaveCount(0);
    await expect(rows.nth(0).getByTestId("decision-unconfirmed")).toContainText("Check their profile");
    await expect(hm.getByRole("button", { name: "Send to 0" })).toBeDisabled();

    // E05-REQ-42, 45: the Hired batch lists Rae and starts with no template, empty.
    await hm.getByRole("radio", { name: "Hired (1)" }).check();
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText("Rae Reopened");
    await expect(hm.getByLabel("Template")).toHaveValue("");
    await expect(hm.getByLabel("Subject")).toHaveValue("");
    await expect(hm.getByLabel("Message", { exact: true })).toHaveValue("");

    // E05-REQ-47, 48: Rae's call logged on the wrong day and not ticked; corrected with a reason.
    await hm.goto(`${raeUrl}?tab=activity`);
    await hm.getByTestId("activity").getByRole("button", { name: "Log contact" }).click();
    const log = hm.getByTestId("log-contact-dialog");
    const today = await log.getByLabel("Date").inputValue();
    await log.getByRole("button", { name: "Log contact" }).click();
    await expect(log).toBeHidden();
    const contact = hm.getByTestId("logged-contact");
    // Each Correct names its contact (E05-REQ-47).
    await contact.getByRole("button", { name: /^Correct the phone contact of \w{3} \d{1,2}$/ }).click();
    const correct = hm.getByTestId("correct-contact-dialog");
    await expect(correct.getByRole("button", { name: "Save correction" })).toBeDisabled();
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - 1);
    const yesterday = day.toISOString().slice(0, 10);
    await correct.getByLabel("Date").fill(yesterday);
    await correct.getByLabel("This was the decision").check();
    await correct.getByLabel("Reason").fill("The call was yesterday, and it gave the decision.");
    await correct.getByRole("button", { name: "Save correction" }).click();
    await expect(correct).toBeHidden();
    await expect(contact.getByTestId("contact-decision")).toBeVisible();
    const entry = hm.getByTestId("history-entry").first();
    await expect(entry).toContainText(/Rhea Rules corrected a logged contact: date \w{3} \d{1,2} → \w{3} \d{1,2}, marked as the decision/);
    await expect(entry.getByTestId("history-reason")).toHaveText("The call was yesterday, and it gave the decision.");

    // The readout now counts Rae as told.
    await hm.goto(roleUrl);
    await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 1 of 2 told · 1 within 5 business days");

    // E05-REQ-43: a Failed decision message for the hire, after Rae was told: no Try again, and the card says why.
    const raeId = raeUrl.split("/").at(-1)!;
    const late = uuidv7();
    await pool.query(
      `INSERT INTO message (id, application_id, kind, to_email, subject, body, status, failure, attempts, idempotency_key, created_at, updated_at)
       VALUES ($1, $2, 'decision', 'rae.reopened.e2e@example.org', 'Welcome late', 'Welcome.', 'failed', 'refused', 1, $3, now(), now())`,
      [late, raeId, late],
    );
    // E07-REQ-41: a step email with a personal link that was never confirmed is not resent, and the row says so.
    const linkId = uuidv7();
    await pool.query(
      `INSERT INTO message (id, application_id, kind, to_email, subject, body, status, attempts, redacted, idempotency_key, created_at, updated_at)
       VALUES ($1, $2, 'step_sent', 'rae.reopened.e2e@example.org', 'A next step', 'Open [personal link]', 'sending', 1, true, $3, now() - interval '12 minutes', now() - interval '12 minutes')`,
      [linkId, raeId, linkId],
    );
    await hm.goto(`${raeUrl}?tab=activity`);
    const lateRow = hm.getByTestId("message").filter({ hasText: "Welcome late" });
    await expect(lateRow.getByTestId("message-retry-blocked")).toHaveText("Not sent again: this candidate was already told.");
    await expect(lateRow.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(hm.getByTestId("message-stuck-link")).toHaveText(
      "We couldn't confirm this email arrived. It held Rae's personal link, so we don't resend it.",
    );
    await expect(hm.getByRole("button", { name: "Try again" })).toHaveCount(0);

    // D12, E05-REQ-49: another hiring manager sees no Correct on Rhea's contact; an admin does.
    const other = await (await browser.newContext()).newPage();
    await signIn(other, OTHER_HM_EMAIL);
    await other.goto(`${raeUrl}?tab=activity`);
    await expect(other.getByTestId("logged-contact")).toBeVisible();
    await expect(other.getByTestId("logged-contact").getByRole("button", { name: /^Correct/ })).toHaveCount(0);
    const admin = await (await browser.newContext()).newPage();
    await signIn(admin, E2E_ADMIN_EMAIL);
    await admin.goto(`${raeUrl}?tab=activity`);
    await expect(admin.getByTestId("logged-contact").getByRole("button", { name: /^Correct the phone contact of/ })).toBeVisible();
  } finally {
    await pool.query(`UPDATE message_template SET retired_at = NULL WHERE id = $1`, [WELCOME_ABOARD]);
    await pool.end();
  }
});
