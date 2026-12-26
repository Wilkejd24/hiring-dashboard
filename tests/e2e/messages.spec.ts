import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { expectHeld, sendHeldNow } from "./message-hold";
import { openTab } from "./profile-tabs";
import { emailsTo } from "./outbox";
import { signInToRoles as signIn } from "./sign-in-by-link";
import { addUser, addCandidate } from "./messages-setup";
import { checkCancelAndSend, checkResendDeclineAndTemplate } from "./messages-later";

/** Story 5.1 (E05-UJ-1): send a message from the profile, through the capture transport. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "mona.messages@example.org";
const HM_NAME = "Mona Messenger";
const IVY_EMAIL = "ivy.interviewer@example.org";
const IVY_NAME = "Ivy Interviewer";
const ROLE = "Children's Director";
const CANDIDATE_EMAIL = "sam.rivera.e2e@example.org";

test("the hiring manager sends an edited templated message; it shows Sent and in the history; an interviewer sees it but can't send", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });

  // The first link request creates the admin only while there are no users (see roles.spec.ts).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a code" }).click();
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

  await checkResendDeclineAndTemplate({ pool, hm, row, CANDIDATE_EMAIL, browser, IVY_EMAIL, samUrl, roleUrl, ROLE });
});

/** Story 5.3 (E05-UJ-3): the no-contact flag on the list, the profile and the roles home; Log contact clears it. */
test("an open candidate with no contact for 15 days is flagged; logging a call clears it; an interviewer sees it but can't log", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });

  // The admin exists already when the first test ran; otherwise this creates it (see roles.spec.ts).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a code" }).click();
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
  await checkCancelAndSend({ fredCard, HM_NAME, hm, send, dialog, yesterdayIso });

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
