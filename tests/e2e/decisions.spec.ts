import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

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
  await expect(page).toHaveURL(/\/$/);
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true)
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

async function end(page: Page, menu: "Decline…" | "Record hire…", verb: "Decline" | "Record hire") {
  await page.getByRole("button", { name: "Move ▾" }).click();
  await page.getByRole("menuitem", { name: menu, exact: true }).click();
  const dialog = page.getByTestId("move-dialog");
  await dialog.getByLabel("Reason").fill("Decided by the consistory");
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
  await hm.getByRole("button", { name: "Role status ▾" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

  await addCandidate(hm, roleUrl, "Ana Lopez", "ana.lopez.e2e@example.org");
  await addCandidate(hm, roleUrl, "Ben Noemail");
  await addCandidate(hm, roleUrl, "Cal Price", "cal.price.e2e@example.org");
  const deeUrl = await addCandidate(hm, roleUrl, "Dee Quinn", "dee.quinn.e2e@example.org");

  // E05-REQ-38: declining Dee (with an email) offers a decision message, opened with the first decision template.
  await hm.goto(deeUrl);
  await end(hm, "Decline…", "Decline");
  const prompt = hm.getByTestId("decision-prompt");
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText("Send a decision message?");
  await prompt.getByRole("button", { name: "Write decision message" }).click();
  const send = hm.getByTestId("send-message-dialog");
  await expect(send.getByLabel("Template")).toHaveValue("0193c000-0000-7000-8000-000000000003");
  await expect(send.getByLabel("Subject")).toHaveValue(`Your application for ${ROLE}`);
  await expect(send.getByLabel("Message")).toHaveValue(/^Hi Dee,\n/);
  await expect(send.getByRole("radio", { name: "Decision" })).toBeChecked();
  await send.getByRole("button", { name: "Send", exact: true }).click();
  await expect(send).toBeHidden();
  await expect(hm.getByTestId("message-status")).toHaveText("Sent");

  // No email address: no prompt.
  await hm.goto(roleUrl);
  await hm.getByRole("link", { name: "Ben Noemail" }).click();
  await end(hm, "Decline…", "Decline");
  await expect(hm.getByTestId("decision-prompt")).toHaveCount(0);

  // Record hire offers it too; "Not now" leaves it.
  await hm.goto(roleUrl);
  await hm.getByRole("link", { name: "Cal Price" }).click();
  await end(hm, "Record hire…", "Record hire");
  await expect(hm.getByTestId("decision-prompt")).toBeVisible();
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();
  await expect(hm.getByTestId("decision-prompt")).toBeHidden();
  await expect(hm.getByTestId("send-message-dialog")).toBeHidden();

  // Close-out: Ana (still open) is declined with the role; nothing is sent automatically.
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "Role status ▾" }).click();
  await hm.getByRole("menuitem", { name: "Mark filled…" }).click();
  const closeOut = hm.getByTestId("status-dialog");
  await closeOut.getByLabel("How many documents were emailed as attachments during this hire?").fill("0");
  await closeOut.getByLabel("Reason for declining the open applications").fill("Position filled.");
  await closeOut.getByRole("button", { name: "Mark filled" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Filled");
  expect(await emailsTo("ana.lopez.e2e@example.org")).toHaveLength(0);

  // OKR-2, E05-REQ-33: the readout on the Filled role.
  await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 1 of 4 told · 1 within 5 business days");
  await hm.getByTestId("send-decisions-link").click();
  await expect(hm.getByRole("heading", { name: "Send decision messages", level: 1 })).toBeVisible();

  // E05-REQ-34, 35: each listed with a tick; Ben has no email; the preview fills in for one recipient.
  const rows = hm.getByTestId("decision-recipient");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Ana Lopez");
  await expect(rows.nth(1)).toContainText("Ben Noemail");
  await expect(rows.nth(2)).toContainText("Cal Price");
  await expect(rows.nth(1).getByTestId("decision-no-email")).toBeVisible();
  await expect(hm.getByLabel("Template")).toHaveValue("0193c000-0000-7000-8000-000000000003");
  await expect(hm.getByTestId("decision-preview-body")).toContainText("Hi Ana,");

  // E05-REQ-36: an unknown fill-in is refused before any send.
  const body = hm.getByLabel("Message", { exact: true });
  const original = await body.inputValue();
  await body.fill(`${original}\n\n{nickname}`);
  await hm.getByRole("button", { name: "Send to 2" }).click();
  await expect(hm.getByText("Replace {nickname} before sending.")).toBeVisible();
  await body.fill(`${original}\n\nP.S. Thank you, {first name}.`);
  await expect(hm.getByTestId("decision-preview-body")).toContainText("P.S. Thank you, Ana.");
  await hm.getByLabel("Preview for").selectOption({ label: "Cal Price" });
  await expect(hm.getByTestId("decision-preview-body")).toContainText("P.S. Thank you, Cal.");
  // E05-REQ-35: untick Cal, then tick again.
  await rows.nth(2).getByRole("checkbox").uncheck();
  await expect(hm.getByRole("button", { name: "Send to 1" })).toBeVisible();
  await rows.nth(2).getByRole("checkbox").check();
  await hm.getByRole("button", { name: "Send to 2" }).click();

  // E05-REQ-37: each recipient's result.
  const results = hm.getByTestId("decision-result");
  await expect(results).toHaveCount(3);
  await expect(results.nth(0).getByTestId("decision-result-status")).toHaveText("Sent");
  await expect(results.nth(1).getByTestId("decision-result-status")).toHaveText("Skipped: No email address");
  await expect(results.nth(2).getByTestId("decision-result-status")).toHaveText("Sent");
  expect((await emailsTo("cal.price.e2e@example.org"))[0].text).toMatch(/^Hi Cal,\n/);
  const [mail] = await emailsTo("ana.lopez.e2e@example.org");
  expect(mail.subject).toBe(`Your application for ${ROLE}`);
  expect(mail.text).toMatch(/^Hi Ana,\n/);
  expect(mail.text).toContain("P.S. Thank you, Ana.");

  // The readout now counts Ana; E05-REQ-39: opened again, only Ben is listed.
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("decision-readout-text")).toHaveText("Decision messages: 3 of 4 told · 3 within 5 business days");
  await hm.getByTestId("send-decisions-link").click();
  await expect(hm.getByTestId("decision-recipient")).toHaveCount(1);
  await expect(hm.getByTestId("decision-recipient")).toContainText("Ben Noemail");
  await expect(hm.getByRole("button", { name: "Send to 0" })).toBeDisabled();

  // E05-REQ-40: the interviewer sees the readout but not the link, and is refused the batch page.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(roleUrl);
  await expect(ivy.getByTestId("decision-readout-text")).toHaveText("Decision messages: 3 of 4 told · 3 within 5 business days");
  await expect(ivy.getByTestId("send-decisions-link")).toHaveCount(0);
  await ivy.goto(`${roleUrl}/decisions`);
  await expect(ivy.getByTestId("refused")).toBeVisible();

  await pool.end();
});
