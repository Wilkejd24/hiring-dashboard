import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 5.2 (E05-UJ-2): keep the message templates; Send message offers only active ones. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "tess.templates@example.org";
const IAN_EMAIL = "ian.templates@example.org";
const ROLE = "Templates Worship Leader";
const CANDIDATE_EMAIL = "robin.templates.e2e@example.org";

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

/** The template names the Send message dialog offers on the profile at `url`. */
async function offered(page: Page, url: string): Promise<string[]> {
  await page.goto(url);
  await page.getByRole("button", { name: "Message", exact: true }).click();
  const dialog = page.getByTestId("send-message-dialog");
  const names = (await dialog.getByLabel("Template").locator("option").allTextContents()).filter((n) => n !== "No template");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  return names;
}

test("the hiring manager adds, edits, retires and restores templates; Send message offers only active ones; an interviewer is refused", async ({ browser }) => {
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
  await addUser(pool, HM_EMAIL, "Tess Templates", "hiring_manager");
  await addUser(pool, IAN_EMAIL, "Ian Interviewer", "interviewer");

  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);

  // A candidate with an email address, to see what Send message offers.
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Robin Templeton");
  await add.getByLabel("Email address").fill(CANDIDATE_EMAIL);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name: "Robin Templeton", level: 1 })).toBeVisible();
  const profileUrl = hm.url();
  expect(await offered(hm, profileUrl)).toContain("Next step");

  // The header link, for message.send holders.
  await hm.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(hm).toHaveURL(/\/settings$/);
  await hm.getByRole("main").getByRole("link", { name: /^Message templates/ }).click();
  await expect(hm).toHaveURL(/\/settings\/templates$/);
  await expect(hm.getByRole("navigation", { name: "Hiring settings" }).getByRole("link", { name: "Message templates" })).toHaveAttribute("aria-current", "page");
  await expect(hm.getByRole("heading", { name: "Message templates", level: 2 })).toBeVisible();
  const active = hm.getByTestId("active-templates");
  await expect(active.getByTestId("template-name")).toContainText(["Application update", "Next step", "Not moving forward", "Position filled", "Welcome aboard", "Welcome", "Welcome reminder"]);

  // E05-REQ-21: the editor lists the four fill-ins with what each becomes.
  await hm.getByRole("button", { name: "+ New template" }).click();
  const dialog = hm.getByTestId("template-dialog");
  const fillIns = dialog.getByTestId("fill-ins");
  for (const f of ["{first name}", "{full name}", "{role title}", "{sender name}"]) await expect(fillIns).toContainText(f);
  await expect(fillIns).toContainText("The candidate's first name");

  // E05-REQ-22: an unknown fill-in is refused by name.
  await dialog.getByLabel("Name").fill("Interview invite");
  await dialog.getByLabel("Subject").fill("An interview for {role title}");
  await dialog.getByLabel("Message").fill("Hi {nickname},\n\nWe'd like to meet you.\n\n{sender name}");
  await dialog.getByRole("button", { name: "Add template" }).click();
  await expect(dialog).toContainText("{nickname} isn't a fill-in. Use only the fill-ins listed.");

  // E05-REQ-23: a name another template has, whatever its case.
  await dialog.getByLabel("Message").fill("Hi {first name},\n\nWe'd like to meet you.\n\n{sender name}");
  await dialog.getByLabel("Name").fill("next step");
  await dialog.getByRole("button", { name: "Add template" }).click();
  await expect(dialog).toContainText("A template with this name already exists.");

  // E05-REQ-18: create.
  await dialog.getByLabel("Name").fill("Interview invite");
  await dialog.getByRole("button", { name: "Add template" }).click();
  await expect(dialog).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Template added");
  await expect(active.getByTestId("template-name").filter({ hasText: "Interview invite" })).toHaveCount(1);

  // E05-REQ-18: edit Next step's body.
  await hm.getByRole("button", { name: "Edit Next step" }).click();
  const edit = hm.getByTestId("template-dialog");
  await expect(edit.getByLabel("Name")).toHaveValue("Next step");
  await edit.getByLabel("Message").fill("Hi {first name},\n\nThe next step is a call with our team.\n\n{sender name}");
  await edit.getByRole("button", { name: "Save template" }).click();
  await expect(edit).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Template saved");

  // E05-REQ-19: retire Next step.
  await hm.getByRole("button", { name: "Retire Next step" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Template retired");
  // Focus follows the row to its counterpart button.
  await expect(hm.getByRole("button", { name: "Restore Next step" })).toBeFocused();
  const retired = hm.getByTestId("retired-templates");
  await expect(retired.getByTestId("template-name")).toHaveText(["Next step"]);
  await expect(active.getByTestId("template-name").filter({ hasText: "Next step" })).toHaveCount(0);

  // E05-REQ-20: Send message offers the new template, not the retired one.
  const whileRetired = await offered(hm, profileUrl);
  expect(whileRetired).toContain("Interview invite");
  expect(whileRetired).not.toContain("Next step");

  // Restore: offered again, with the edited body.
  await hm.goto("/templates");
  await expect(hm).toHaveURL(/\/settings\/templates$/);
  await hm.getByRole("button", { name: "Restore Next step" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Template restored");
  await expect(hm.getByRole("button", { name: "Retire Next step" })).toBeFocused();
  await expect(hm.getByTestId("retired-templates")).toHaveCount(0);
  await hm.goto(profileUrl);
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  const send = hm.getByTestId("send-message-dialog");
  await send.getByLabel("Template").selectOption({ label: "Next step" });
  await expect(send.getByLabel("Message")).toHaveValue("Hi Robin,\n\nThe next step is a call with our team.\n\nTess Templates");

  // Automatic emails: edit the wording, see the preview, get the validation error and the location warning, reset to default.
  await hm.goto("/settings/templates");
  const auto = hm.getByTestId("automatic-emails");
  await expect(auto.getByTestId("automatic-email-row")).toHaveCount(10);
  await expect(auto.locator('[data-key="interview_pick_again"]')).toContainText("Please pick another time");
  await auto.getByRole("button", { name: "Edit Please pick another time" }).click();
  await expect(hm.getByTestId("automatic-email-dialog").getByLabel("Subject")).toHaveValue("Please pick another interview time");
  await hm.getByTestId("automatic-email-dialog").getByRole("button", { name: "Cancel" }).click();
  await auto.getByRole("button", { name: "Edit Interview cancelled" }).click();
  const autoDialog = hm.getByTestId("automatic-email-dialog");
  await autoDialog.getByLabel("Message").fill("Hi {first_name}, {nickname}");
  await autoDialog.getByRole("button", { name: "Save email" }).click();
  await expect(autoDialog).toContainText("{nickname} isn't a field for this email");
  await autoDialog.getByLabel("Message").fill("Hi {first_name}, we cancelled your {role} interview.");
  await expect(autoDialog.getByTestId("automatic-email-preview-body")).toHaveText("Hi Jordan, we cancelled your Youth Pastor interview.");
  await autoDialog.getByRole("button", { name: "Save email" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Email saved");
  await expect(auto.locator('[data-key="interview_cancelled"]')).toContainText("Edited");
  await auto.getByRole("button", { name: "Edit Interview cancelled" }).click();
  hm.once("dialog", (d) => void d.accept());
  await hm.getByTestId("automatic-email-dialog").getByRole("button", { name: "Reset to default" }).click();
  await expect(auto.locator('[data-key="interview_cancelled"]')).toContainText("Default");
  await auto.getByRole("button", { name: "Edit Interview scheduled" }).click();
  await hm.getByTestId("automatic-email-dialog").getByLabel("Message").fill("Hi {first_name}, see you {interview_date}.");
  await expect(hm.getByTestId("automatic-email-warning")).toContainText("no location field");
  hm.once("dialog", (d) => void d.accept());
  await hm.getByTestId("automatic-email-dialog").getByRole("button", { name: "Cancel" }).click();

  // E05-REQ-40: the interviewer has no link and is refused the page.
  const ian = await (await browser.newContext()).newPage();
  await signIn(ian, IAN_EMAIL);
  await expect(ian.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await ian.goto("/templates");
  await expect(ian.getByTestId("refused")).toBeVisible();
  await expect(ian.getByRole("button", { name: "+ New template" })).toHaveCount(0);
  const { rows } = await pool.query(
    `SELECT e.outcome FROM audit_event e JOIN "user" u ON u.id = e.actor_user_id WHERE u.email = $1 AND e.action = 'message_template.listed'`,
    [IAN_EMAIL],
  );
  expect(rows).toEqual([{ outcome: "refused" }]);

  await pool.end();
});
