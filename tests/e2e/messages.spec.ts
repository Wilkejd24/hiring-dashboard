import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectHeld, releaseHeldMessages, sendHeldNow } from "./message-hold";
import { openTab } from "./profile-tabs";

/** Story 5.1 (E05-UJ-1): send a message from the profile, through the capture transport. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "mona.messages@example.org";
const HM_NAME = "Mona Messenger";
const IVY_EMAIL = "ivy.interviewer@example.org";
const IVY_NAME = "Ivy Interviewer";
const ROLE = "Children's Director";
const CANDIDATE_EMAIL = "sam.rivera.e2e@example.org";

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

test("the hiring manager sends an edited templated message; it shows Sent and in the history; an interviewer sees it but can't send", async ({ browser }) => {
  test.setTimeout(240_000);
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
  await addUser(pool, IVY_EMAIL, IVY_NAME, "interviewer");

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

  // E05-REQ-07: no email address, no Send message, one line why.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Pat Noemail");
  await openTab(hm, "Activity");
  const patCard = hm.getByTestId("activity");
  await expect(patCard.getByTestId("messages-no-email")).toHaveText("Pat has no email address, so messages can't be sent.");
  await expect(hm.getByRole("button", { name: "Message", exact: true })).toHaveCount(0);
  // Story 5.3: a call can still be logged for a candidate with no email address.
  await expect(patCard.getByRole("button", { name: "Log contact" })).toBeVisible();

  // E05-REQ-01..03: template → server-filled draft → edit → Send.
  await hm.goto(roleUrl);
  const samUrl = await addCandidate(hm, "Sam Rivera", CANDIDATE_EMAIL);
  await openTab(hm, "Activity");
  const card = hm.getByTestId("activity");
  // E07-REQ-37: the Messages filter is empty before anything is sent.
  await card.getByRole("button", { name: "Messages", exact: true }).click();
  await expect(card.getByTestId("activity-empty")).toBeVisible();
  await card.getByRole("button", { name: "All", exact: true }).click();
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  const dialog = hm.getByTestId("send-message-dialog");
  await expect(dialog).toContainText(CANDIDATE_EMAIL);
  await dialog.getByLabel("Template").selectOption({ label: "Application update" });
  await expect(dialog.getByLabel("Subject")).toHaveValue(`Your application for ${ROLE}`);
  await expect(dialog.getByLabel("Message")).toHaveValue(/^Hi Sam,\n\nThank you for your interest in the Children's Director position/);
  await expect(dialog.getByLabel("Message")).toHaveValue(new RegExp(`${HM_NAME}\\nChrist Community Church$`));
  await expect(dialog.getByRole("radio", { name: "Update" })).toBeChecked();

  // E05-REQ-04: a fill-in left in is refused by name.
  await dialog.getByLabel("Message").fill("Hi {first name}, a quick update.");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toContainText("Replace {first name} before sending.");

  const body = "Hi Sam,\n\nWe're still reviewing applications and will be in touch next week.\n\nMona";
  await dialog.getByLabel("Message").fill(body);
  await dialog.getByLabel("Subject").fill("A quick update");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Message scheduled: it goes in 5 minutes unless you cancel it");

  await openTab(hm, "Activity");
  // E05-REQ-13: on the card with kind, subject, status, sender; full text on request.
  const row = card.getByTestId("message");
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("message-subject")).toHaveText("A quick update");
  // Story 9.4: held for 5 minutes with its countdown; nothing has gone out yet; Send now sends it.
  await expectHeld(row);
  expect(await emailsTo(CANDIDATE_EMAIL)).toHaveLength(0);
  await sendHeldNow(row);
  await expect(row).toContainText("Update");
  await expect(row).toContainText(HM_NAME);
  await expect(row.getByTestId("message-body")).toHaveCount(0);
  await row.getByRole("button", { name: "Show message" }).click();
  await expect(row.getByTestId("message-body")).toHaveText(body);

  // E07-REQ-36: the sent message shows once, as its own row; no change row repeats it (and none holds its text).
  await expect(hm.getByTestId("history-entry").filter({ hasText: "sent Sam a message" })).toHaveCount(0);
  await expect(hm.getByTestId("history-entry").filter({ hasText: "still reviewing" })).toHaveCount(0);

  // E05-REQ-03, 08, 09: the capture file holds exactly the edited text, Reply-To the sender.
  const [mail] = await emailsTo(CANDIDATE_EMAIL);
  expect(mail).toMatchObject({ subject: "A quick update", text: body, replyTo: HM_EMAIL });

  // Story 6.10: a message stuck Sending 23 hours or more is sent again only after confirming, with a new key.
  const { rows: stuckRows } = await pool.query<{ id: string }>(
    `UPDATE message SET status = 'sending', sent_at = NULL, provider_id = NULL, updated_at = now() - interval '30 hours', created_at = now() - interval '30 hours'
     WHERE subject = 'A quick update' RETURNING id`,
  );
  const stuckId = stuckRows[0].id;
  await hm.reload();
  await expect(row.getByTestId("message-unconfirmed")).toHaveText("Not confirmed: this message may have reached the candidate.");
  await expect(row.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await row.getByRole("button", { name: "Send again" }).click();
  const resend = hm.getByTestId("resend-dialog");
  const confirmResend = resend.getByRole("button", { name: "Send again" });
  await expect(confirmResend).toBeDisabled();
  await resend.getByLabel("I've checked the candidate didn't receive it").check();
  await confirmResend.click();
  await expect(resend).toBeHidden();
  await expect(row.getByTestId("message-status")).toHaveText("Sent");
  await expect.poll(async () => (await emailsTo(CANDIDATE_EMAIL)).length).toBe(2);
  expect((await emailsTo(CANDIDATE_EMAIL))[1]).toMatchObject({ subject: "A quick update", idempotencyKey: `${stuckId}/2` });

  // D7: the interviewer sees the message but has no Send message.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(`${samUrl}?tab=activity`);
  const ivyCard = ivy.getByTestId("activity");
  await expect(ivyCard.getByTestId("message-subject")).toHaveText("A quick update");
  await expect(ivy.getByRole("button", { name: "Message", exact: true })).toHaveCount(0);
  await expect(ivyCard.getByTestId("messages-not-sender")).toBeVisible();

  // Story 13 (E07-REQ-52, 53): the decline is recorded, then the message is sent; when the send fails the decline stays and Retry sends it.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Tess Decline", "tess.decline@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  const declineDialog = hm.getByTestId("move-dialog");
  await declineDialog.getByLabel("Reason").fill("Not a fit for this role");
  await expect(declineDialog.getByRole("button", { name: "Decline", exact: true })).toBeEnabled();
  let actions = 0;
  await hm.route("**/*", (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      actions += 1;
      if (actions >= 2) return route.abort();
    }
    return route.continue();
  });
  await declineDialog.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(hm.getByTestId("send-failed")).toContainText("Tess Decline is declined. The decision message was not sent.");
  await hm.unroute("**/*");
  const openMove = hm.locator("[data-testid=move-dialog][open]");
  await openMove.getByRole("button", { name: "Retry" }).click();
  await expect(openMove).toHaveCount(0);
  await expect(hm.getByTestId("profile-outcome")).toHaveText("Declined");
  // Story 9.4: the retried decision message is held too; the tick sends it, once.
  expect(await emailsTo("tess.decline@example.org")).toHaveLength(0);
  await releaseHeldMessages(pool);
  await expect.poll(async () => (await emailsTo("tess.decline@example.org")).length).toBe(1);

  // Story 9.6 (E09-REQ-23..25): a stage names a suggested template; a move offers it filled in and sends nothing.
  await hm.goto(`${roleUrl}/setup?step=3`);
  await hm.getByLabel("Stage 2 suggested message").selectOption({ label: "Application update" });
  await hm.getByRole("button", { name: "Save stages" }).click();
  await expect(hm.getByRole("status").filter({ hasText: "Stages saved." })).toBeVisible();
  await hm.goto(roleUrl);
  await addCandidate(hm, "Gwen Greet", "gwen.greet.e2e@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
  await hm.getByTestId("move-dialog").getByRole("button", { name: "Move", exact: true }).click();
  const offer = hm.getByTestId("stage-suggestion");
  await expect(offer.getByRole("heading", { name: "Send Application update?" })).toBeVisible();
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toBeHidden();
  expect(await emailsTo("gwen.greet.e2e@example.org")).toHaveLength(0);
  expect((await pool.query(`SELECT 1 FROM message m JOIN application a ON a.id = m.application_id JOIN person p ON p.id = a.person_id WHERE p.email = 'gwen.greet.e2e@example.org'`)).rowCount).toBe(0);

  // The same offer opens the message filled in; still nothing is sent until a person presses Send.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Hal Hello", "hal.hello.e2e@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
  await hm.getByTestId("move-dialog").getByRole("button", { name: "Move", exact: true }).click();
  await hm.getByTestId("stage-suggestion").getByRole("button", { name: "Open Application update" }).click();
  const filled = hm.getByTestId("send-message-dialog");
  await expect(filled.getByLabel("Template")).toHaveValue(/.+/);
  await expect(filled.getByLabel("Subject")).toHaveValue(`Your application for ${ROLE}`);
  await expect(filled.getByLabel("Message")).toHaveValue(/^Hi Hal,/);
  await filled.getByRole("button", { name: "Cancel" }).click();
  expect(await emailsTo("hal.hello.e2e@example.org")).toHaveLength(0);

  await pool.end();
});

/** Story 5.3 (E05-UJ-3): the no-contact flag on the list, the profile and the roles home; Log contact clears it. */
test("an open candidate with no contact for 15 days is flagged; logging a call clears it; an interviewer sees it but can't log", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });

  // The admin exists already when the first test ran; otherwise this creates it (see roles.spec.ts).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, IVY_EMAIL, IVY_NAME, "interviewer");

  const role = "Nursery Coordinator";
  const todayText = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }).format(new Date());
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [y, m, d] = todayIso.split("-").map(Number);
  const yesterdayIso = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(role);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

  await hm.goto(roleUrl);
  const noraUrl = await addCandidate(hm, "Nora Waiting", "nora.waiting.e2e@example.org");
  const noraId = noraUrl.split("/applications/")[1].split(/[?#]/)[0];
  await hm.goto(roleUrl);
  const fredUrl = await addCandidate(hm, "Fred Fresh", "fred.fresh.e2e@example.org");
  // Back-date Nora 15 calendar days in the church's time zone (test data step).
  await pool.query(
    `UPDATE application SET created_at = ((now() AT TIME ZONE 'America/Chicago') - interval '15 days') AT TIME ZONE 'America/Chicago' WHERE id = $1`,
    [noraId],
  );

  // E05-REQ-26: the flag and the days on the candidate list; a fresh candidate is not flagged.
  await hm.goto(roleUrl);
  const noraRow = hm.getByTestId("candidate-row").filter({ hasText: "Nora Waiting" });
  await expect(noraRow.getByTestId("no-contact-flag")).toHaveText("⚠ No reply in 15 days");
  await expect(hm.getByTestId("candidate-row").filter({ hasText: "Fred Fresh" }).getByTestId("no-contact-flag")).toHaveCount(0);

  // Sorting by Last contact puts the flagged (longest wait) first; descending puts it last.
  await hm.goto(`${roleUrl}?sort=contact`);
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Nora Waiting");
  await hm.goto(`${roleUrl}?sort=contact&dir=desc`);
  await expect(hm.getByTestId("candidate-row").last()).toContainText("Nora Waiting");
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Fred Fresh");

  // E05-REQ-27: the count on the roles home.
  await hm.goto("/roles");
  const roleRow = hm.getByTestId("role-row").filter({ hasText: role });
  await expect(roleRow.getByTestId("role-no-contact-count")).toHaveText("⚠ 1 with no reply in 14+ days");

  // E05-REQ-26 on the profile; E05-REQ-28, 29: log a phone call today.
  await hm.goto(`${noraUrl}?tab=activity`);
  await expect(hm.getByTestId("profile-last-contact")).toHaveText("⚠ No reply in 15 days");
  const card = hm.getByTestId("activity");
  await card.getByRole("button", { name: "Log contact" }).click();
  const dialog = hm.getByTestId("log-contact-dialog");
  await expect(dialog.getByRole("radio", { name: "Phone" })).toBeChecked();
  await expect(dialog.getByTestId("contact-decision-hint")).toHaveText("No decision is recorded on this application yet.");
  await dialog.getByLabel("Note (optional)").fill("Left voicemail");
  await dialog.getByRole("button", { name: "Log contact" }).click();
  await expect(dialog).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Contact logged");
  const contact = card.getByTestId("logged-contact");
  await expect(contact).toHaveCount(1);
  await expect(contact.getByTestId("contact-way")).toHaveText("Phone");
  await expect(contact.getByTestId("contact-note")).toHaveText("Left voicemail");
  await expect(contact).toContainText(HM_NAME);
  await expect(hm.getByTestId("no-contact-flag")).toHaveCount(0);
  await expect(hm.getByTestId("profile-last-contact")).toHaveText(`Last contact ${todayText}`);
  await expect(contact).toContainText(todayText);
  // E07-REQ-36: the logged contact shows once, as its own row.
  await expect(hm.getByTestId("history-entry").filter({ hasText: "logged a contact" })).toHaveCount(0);

  // E05-REQ-30: a contact logged as the decision shows a Decision badge.
  await card.getByRole("button", { name: "Log contact" }).click();
  await dialog.getByRole("radio", { name: "Email outside the app" }).check();
  await dialog.getByLabel("This was the decision").check();
  await dialog.getByRole("button", { name: "Log contact" }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByTestId("logged-contact")).toHaveCount(2);
  await expect(card.getByTestId("contact-decision")).toHaveCount(1);
  await expect(card.getByTestId("logged-contact").first().getByTestId("contact-way")).toHaveText("Email outside the app");

  // The flag clears on the list and the roles home.
  await hm.goto(roleUrl);
  await expect(noraRow.getByTestId("no-contact-flag")).toHaveCount(0);
  await hm.goto("/roles");
  await expect(roleRow.getByTestId("role-no-contact-count")).toHaveCount(0);

  // E05-REQ-29: a Sent message comes before a contact logged for an earlier day, though logged after it.
  await hm.goto(`${fredUrl}?tab=activity`);
  const fredCard = hm.getByTestId("activity");
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  const send = hm.getByTestId("send-message-dialog");
  await send.getByLabel("Subject").fill("Thanks for applying");
  await send.getByLabel("Message").fill("Hi Fred, thanks for applying.");
  await send.getByRole("button", { name: "Send", exact: true }).click();
  await expect(send).toBeHidden();
  // Story 9.4 (E09-REQ-12): Cancel within the hold; it is Cancelled, never sent. Then send it again, and Send now.
  const cancelledRow = fredCard.getByTestId("message").first();
  await expectHeld(cancelledRow);
  await cancelledRow.getByRole("button", { name: "Cancel message" }).click();
  await expect(cancelledRow.getByTestId("message-status")).toHaveText("Cancelled");
  await expect(cancelledRow.getByTestId("message-cancelled")).toHaveText(`Cancelled by ${HM_NAME}. It was never sent.`);
  await expect(cancelledRow.getByRole("button", { name: "Send now" })).toHaveCount(0);
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  await send.getByLabel("Subject").fill("Thanks for applying");
  await send.getByLabel("Message").fill("Hi Fred, thanks for applying.");
  await send.getByRole("button", { name: "Send", exact: true }).click();
  await expect(send).toBeHidden();
  await sendHeldNow(fredCard.getByTestId("message").first());
  expect(await emailsTo("fred.fresh.e2e@example.org")).toHaveLength(1);
  await fredCard.getByRole("button", { name: "Log contact" }).click();
  await dialog.getByLabel("Date").fill(yesterdayIso);
  await dialog.getByRole("button", { name: "Log contact" }).click();
  await expect(dialog).toBeHidden();
  await expect(fredCard.getByTestId("logged-contact")).toHaveCount(1);
  await expect(fredCard.locator("li").first()).toHaveAttribute("data-testid", "message");
  await expect(fredCard.locator("li").last()).toHaveAttribute("data-testid", "logged-contact");

  // D7: the interviewer sees the logged contacts but has no Log contact.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(`${noraUrl}?tab=activity`);
  const ivyCard = ivy.getByTestId("activity");
  await expect(ivyCard.getByTestId("logged-contact")).toHaveCount(2);
  await expect(ivyCard.getByRole("button", { name: "Log contact" })).toHaveCount(0);

  await pool.end();
});

test("Epic 16: a message with an uploaded file is scheduled for later, moved, and sent with the file", async ({ browser }) => {
  test.setTimeout(120_000);
  // A phone, to check the dialog fits (docs/brand/DESIGN.md).
  const hm = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.locator("a", { hasText: ROLE }).first().click();
  const address = "lee.later@example.org";
  await addCandidate(hm, "Lee Later", address);
  await openTab(hm, "Activity");
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  const dialog = hm.getByTestId("send-message-dialog");
  await dialog.getByLabel("Subject").fill("Your visit");
  await dialog.getByLabel("Message", { exact: true }).fill("Details attached.");
  await dialog.getByRole("button", { name: "Attach files" }).click();
  await dialog.getByLabel("Upload a file to attach").setInputFiles({ name: "visit.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nvisit") });
  await expect(dialog.getByRole("checkbox", { name: /visit\.pdf/ })).toBeChecked();
  await dialog.getByRole("radio", { name: "Later" }).check();
  await expect(dialog.getByLabel("Time (Central)")).toHaveValue("09:00");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Schedule" }).click();
  await expect(dialog).toBeHidden();

  const row = hm.getByTestId("activity-list").locator("li").first();
  await expect(row.getByTestId("message-send-later")).toContainText("at 9:00 AM (Central)");
  await expect(row.getByTestId("message-attachments")).toContainText("visit.pdf");
  await row.getByRole("button", { name: "Change time" }).click();
  const change = hm.getByTestId("change-time-dialog");
  await change.getByLabel("Time (Central)").selectOption("14:15");
  await change.getByRole("button", { name: "Save time" }).click();
  await expect(row.getByTestId("message-send-later")).toContainText("at 2:15 PM (Central)");
  expect(await emailsTo(address)).toHaveLength(0);
  await row.getByRole("button", { name: "Send now" }).click();
  await expect(row.getByTestId("message-status")).toHaveText("Sent");
  const [mail] = (await emailsTo(address)) as unknown as { attachments: { filename: string }[] }[];
  expect(mail.attachments.map((a) => a.filename)).toEqual(["visit.pdf"]);
});
