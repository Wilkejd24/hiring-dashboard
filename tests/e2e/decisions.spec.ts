import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { releaseHeldMessages, sendHeldNow } from "./message-hold";
import { openTab } from "./profile-tabs";
import { recordHireDialog } from "./hired-dialog";

/**
 * Story 5.4 (E05-UJ-4, E05-REQ-32..40, OKR-2): the prompt after a decline or a
 * hire, closing the role, the decision readout, and Send decision messages,
 * through the capture transport.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "dana.decisions@example.org";
const HM_NAME = "Dana Decider";
const IVY_EMAIL = "ivo.interviewer@example.org";
const ROLE = "Music Director";
const NOT_MOVING_FORWARD = "0193c000-0000-7000-8000-000000000003";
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

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function addCandidate(page: Page, roleUrl: string, name: string, email?: string) {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  if (email) await dialog.getByLabel("Email address").fill(email);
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

test("decline prompts a decision message; after close-out the readout counts who was told and the batch tells the rest", async ({ browser }) => {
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
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, IVY_EMAIL, "Ivo Interviewer", "interviewer");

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

  // The batch page needs an ended role (D5).
  await hm.goto(`${roleUrl}/decisions`);
  await expect(hm.getByTestId("role-not-ended")).toContainText("Decision messages are sent after a role is filled or closed.");

  const anaUrl = await addCandidate(hm, roleUrl, "Ana Lopez", "ana.lopez.e2e@example.org");
  const benUrl = await addCandidate(hm, roleUrl, "Ben Noemail");
  const calUrl = await addCandidate(hm, roleUrl, "Cal Price", "cal.price.e2e@example.org");
  const fayUrl = await addCandidate(hm, roleUrl, "Fay Later", "fay.later.e2e@example.org");
  const deeUrl = await addCandidate(hm, roleUrl, "Dee Quinn", "dee.quinn.e2e@example.org");

  // E05-REQ-38: declining Dee (with an email) offers a decision message, opened with "Not moving forward".
  await hm.goto(deeUrl);
  // Story 13 (E07-REQ-50..52): the Decline dialog offers "Send the decision message now" (the default), filled and editable;
  // confirming records the decline, then sends the message.
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  const decline = hm.getByTestId("move-dialog");
  await expect(decline.getByLabel("Send the decision message now")).toBeChecked();
  await expect(decline.getByLabel("Subject")).toHaveValue(`Your application for ${ROLE}`);
  await expect(decline.getByLabel("Message", { exact: true })).toHaveValue(/^Hi Dee,\n/);
  await decline.getByLabel("Reason").fill("Decided by the consistory");
  await decline.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(decline).toBeHidden();
  await expect(hm.getByTestId("decision-prompt")).toBeHidden();
  await openTab(hm, "Activity");
  await sendHeldNow(hm.getByTestId("message"));
  await expect(hm.getByTestId("history-entry").filter({ hasText: "declined Dee" })).toHaveCount(1);

  // E07-REQ-54: no email address: no choice, and the line says to log a contact.
  await hm.goto(benUrl);
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  await expect(hm.getByTestId("move-dialog").getByTestId("decline-no-email")).toHaveText("No email address — log a contact when you tell them.");
  await expect(hm.getByTestId("decline-tell")).toHaveCount(0);
  await hm.getByTestId("move-dialog").getByLabel("Reason").fill("Decided by the consistory");
  await hm.getByTestId("move-dialog").getByRole("button", { name: "Decline", exact: true }).click();
  await expect(hm.getByTestId("profile-outcome")).toBeVisible();
  await expect(hm.getByTestId("decision-prompt")).toBeHidden();

  // Record hire offers it with "Welcome aboard"; Cancel sends nothing.
  const send = hm.getByTestId("send-message-dialog");
  await hm.goto(calUrl);
  await end(hm, "Record hire…", "Record hire");
  await expect(hm.getByTestId("decision-prompt")).toBeVisible();
  await expect(hm.getByTestId("decision-prompt")).toContainText("Welcome aboard");
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Write decision message" }).click();
  await expect(send.getByLabel("Template")).toHaveValue(WELCOME_ABOARD);
  await expect(send.getByLabel("Message")).toHaveValue(/Cal/);
  await send.getByRole("button", { name: "Cancel" }).click();
  await expect(send).toBeHidden();

  // Close-out: Ana and Fay (still open) are declined with the role; nothing is sent automatically.
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Mark filled…" }).click();
  const closeOut = hm.getByTestId("status-dialog");
  await closeOut.getByLabel("How many documents were emailed as attachments during this hire?").fill("0");
  await closeOut.getByLabel("Reason for declining the open applications").fill("Position filled.");
  await closeOut.getByRole("button", { name: "Mark filled" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Filled");
  expect(await emailsTo("ana.lopez.e2e@example.org")).toHaveLength(0);

  // Story 7.2 (E07-REQ-74, 75): the Filled role opens on All with the hired person first, and has no Add or Import.
  await expect(hm.getByTestId("showing-summary")).toContainText("All");
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Hired");
  await expect(hm.getByTestId("import-csv")).toHaveCount(0);
  await expect(hm.getByRole("button", { name: "+ Add candidate" })).toHaveCount(0);

  // OKR-2, E05-REQ-33: the readout on the Filled role.
  await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 1 of 5 told · 1 within 5 business days");
  await hm.getByTestId("send-decisions-link").click();
  await expect(hm.getByRole("heading", { name: "Send decision messages", level: 1 })).toBeVisible();

  // One batch per outcome: Declined first, with "Not moving forward".
  await expect(hm.getByRole("radio", { name: "Declined (3)" })).toBeChecked();
  await expect(hm.getByRole("radio", { name: "Hired (1)" })).toBeVisible();
  const rows = hm.getByTestId("decision-recipient");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Ana Lopez");
  await expect(rows.nth(1)).toContainText("Ben Noemail");
  await expect(rows.nth(2)).toContainText("Fay Later");
  await expect(rows.nth(1).getByTestId("decision-no-email")).toBeVisible();
  await expect(rows.nth(1).getByRole("checkbox")).toHaveCount(0);
  await expect(hm.getByLabel("Template")).toHaveValue(NOT_MOVING_FORWARD);
  await expect(hm.getByTestId("decision-preview-body")).toContainText("Hi Ana,");

  // E05-REQ-36: an unknown fill-in is refused before any send.
  const body = hm.getByLabel("Message", { exact: true });
  const original = await body.inputValue();
  await body.fill(`${original}\n\n{nickname}`);
  await hm.getByRole("button", { name: "Send to 2" }).click();
  await expect(hm.getByText("Replace {nickname} before sending.")).toBeVisible();
  await body.fill(`${original}\n\nP.S. Thank you, {first name}.`);
  await expect(hm.getByTestId("decision-preview-body")).toContainText("P.S. Thank you, Ana.");
  await hm.getByLabel("Preview for").selectOption({ label: "Fay Later" });
  await expect(hm.getByTestId("decision-preview-body")).toContainText("P.S. Thank you, Fay.");
  // E05-REQ-35: leave Fay unticked.
  await rows.nth(2).getByRole("checkbox").uncheck();
  await hm.getByRole("button", { name: "Send to 1" }).click();

  // E05-REQ-37: each recipient's result.
  const results = hm.getByTestId("decision-result");
  await expect(results).toHaveCount(3);
  // Story 9.4 (E09-REQ-16): held for 5 minutes; nothing is sent yet; one Cancel all for the batch.
  await expect(results.nth(0).getByTestId("decision-result-status")).toHaveText("Scheduled: goes in 5 minutes");
  await expect(results.nth(1).getByTestId("decision-result-status")).toHaveText("Skipped: No email address");
  await expect(results.nth(2).getByTestId("decision-result-status")).toHaveText("Not selected");
  await expect(hm.getByTestId("decision-held")).toContainText(/These messages go in \d+:\d\d/);
  expect(await emailsTo("ana.lopez.e2e@example.org")).toHaveLength(0);
  // Cancel all stops it; the screen lists Ana again, and her second try is released by the tick.
  await hm.getByRole("button", { name: "Cancel all" }).click();
  await expect(hm.getByTestId("decision-cancelled")).toHaveText("1 message cancelled.");
  // Other specs may leave held messages of their own; the tick releases them too, so check Ana's mail, not the counts.
  await releaseHeldMessages(pool);
  expect(await emailsTo("ana.lopez.e2e@example.org")).toHaveLength(0);
  await hm.goto(`${roleUrl}/decisions`);
  await expect(hm.getByRole("radio", { name: "Declined (3)" })).toBeChecked();
  await hm.getByLabel("Message", { exact: true }).fill(original + "\n\nP.S. Thank you, {first name}.");
  await rows.nth(2).getByRole("checkbox").uncheck();
  await hm.getByRole("button", { name: "Send to 1" }).click();
  await expect(results.nth(0).getByTestId("decision-result-status")).toHaveText("Scheduled: goes in 5 minutes");
  await releaseHeldMessages(pool);
  const [mail] = await emailsTo("ana.lopez.e2e@example.org");
  expect(mail.subject).toBe(`Your application for ${ROLE}`);
  expect(mail.text).toMatch(/^Hi Ana,\n/);
  expect(mail.text).toContain("P.S. Thank you, Ana.");
  expect(await emailsTo("fay.later.e2e@example.org")).toHaveLength(0);

  // The Hired batch starts from "Welcome aboard".
  await hm.goto(`${roleUrl}/decisions`);
  await expect(hm.getByRole("radio", { name: "Declined (2)" })).toBeChecked();
  await hm.getByRole("radio", { name: "Hired (1)" }).check();
  await expect(hm.getByLabel("Template")).toHaveValue(WELCOME_ABOARD);
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText("Cal Price");
  await hm.getByRole("button", { name: "Send to 1" }).click();
  await expect(results.nth(0).getByTestId("decision-result-status")).toHaveText("Scheduled: goes in 5 minutes");
  await releaseHeldMessages(pool);
  const [welcome] = await emailsTo("cal.price.e2e@example.org");
  expect(welcome.subject).toBe("Welcome to Christ Community Church");

  // The readout counts Ana and Cal; the link stays while Ben and Fay wait.
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 3 of 5 told · 3 within 5 business days");
  await expect(hm.getByTestId("send-decisions-link")).toBeVisible();

  // Ben (no email) and Fay are told by phone, logged as the decision: everyone told, no link.
  for (const url of [benUrl, fayUrl]) {
    await hm.goto(`${url}?tab=activity`);
    await hm.getByTestId("activity").getByRole("button", { name: "Log contact" }).click();
    const log = hm.getByTestId("log-contact-dialog");
    await log.getByLabel("This was the decision").check();
    await log.getByRole("button", { name: "Log contact" }).click();
    await expect(log).toBeHidden();
  }
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 5 of 5 told · 5 within 5 business days");
  await expect(hm.getByTestId("send-decisions-link")).toHaveCount(0);

  // E07-REQ-17, 79: the Needs-you links open the profile with the dialog ready (?open=message, ?open=move) and ?tab= picks the tab.
  await hm.goto(`${anaUrl}?open=message`);
  await expect(hm.getByTestId("send-message-dialog")).toBeVisible();
  await expect(hm).toHaveURL(anaUrl);
  await hm.keyboard.press("Escape");
  await hm.goto(`${anaUrl}?tab=application`);
  await expect(hm.getByRole("tab", { name: "Application" })).toHaveAttribute("aria-selected", "true");

  // E05-REQ-40: the interviewer sees the readout but not the link, no prompt, and is refused the batch page.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(roleUrl);
  await expect(ivy.getByTestId("decision-readout-text")).toHaveText("Decision messages: 5 of 5 told · 5 within 5 business days");
  await expect(ivy.getByTestId("send-decisions-link")).toHaveCount(0);
  await ivy.goto(`${anaUrl}?tab=activity`);
  await expect(ivy.getByTestId("activity")).toBeVisible();
  await expect(ivy.getByTestId("decision-prompt")).toHaveCount(0);
  await ivy.goto(`${roleUrl}/decisions`);
  await expect(ivy.getByTestId("refused")).toBeVisible();

  await pool.end();
});
