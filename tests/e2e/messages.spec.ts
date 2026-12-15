import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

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
  await expect(page).toHaveURL(/\/$/);
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true)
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
  await hm.getByRole("button", { name: "Role status ▾" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

  // E05-REQ-07: no email address, no Send message, one line why.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Pat Noemail");
  const patCard = hm.getByTestId("messages-card");
  await expect(patCard.getByTestId("messages-no-email")).toHaveText("Pat has no email address, so messages can't be sent.");
  await expect(patCard.getByRole("button", { name: "Send message" })).toHaveCount(0);

  // E05-REQ-01..03: template → server-filled draft → edit → Send.
  await hm.goto(roleUrl);
  const samUrl = await addCandidate(hm, "Sam Rivera", CANDIDATE_EMAIL);
  const card = hm.getByTestId("messages-card");
  await expect(card).toContainText("No messages yet.");
  await card.getByRole("button", { name: "Send message" }).click();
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
  await expect(hm.getByTestId("saved-message")).toHaveText("Message sent");

  // E05-REQ-13: on the card with kind, subject, status, sender; full text on request.
  const row = card.getByTestId("message");
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("message-subject")).toHaveText("A quick update");
  await expect(row.getByTestId("message-status")).toHaveText("Sent");
  await expect(row).toContainText("Update");
  await expect(row).toContainText(HM_NAME);
  await expect(row.getByTestId("message-body")).toHaveCount(0);
  await row.getByRole("button", { name: "Show message" }).click();
  await expect(row.getByTestId("message-body")).toHaveText(body);

  // E05-REQ-14: history entry without the text.
  const latest = hm.getByTestId("history-entry").first();
  await expect(latest).toContainText(`${HM_NAME} sent Sam a message (Update)`);
  await expect(latest).not.toContainText("still reviewing");

  // E05-REQ-03, 08, 09: the capture file holds exactly the edited text, Reply-To the sender.
  const [mail] = await emailsTo(CANDIDATE_EMAIL);
  expect(mail).toMatchObject({ subject: "A quick update", text: body, replyTo: HM_EMAIL });

  // D7: the interviewer sees the message but has no Send message.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(samUrl);
  const ivyCard = ivy.getByTestId("messages-card");
  await expect(ivyCard.getByTestId("message-subject")).toHaveText("A quick update");
  await expect(ivyCard.getByRole("button", { name: "Send message" })).toHaveCount(0);
  await expect(ivyCard.getByTestId("messages-not-sender")).toBeVisible();

  await pool.end();
});
