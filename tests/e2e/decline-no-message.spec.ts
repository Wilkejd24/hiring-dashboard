import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { sendHeldNow } from "./message-hold";
import { emailsTo } from "./outbox";
import { openTab } from "./profile-tabs";
import { signInToRoles as signIn } from "./sign-in-by-link";

/** Decline someone and send nothing, on a phone; then send a message after all. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "nell.nomessage@example.org";
const ROLE = "Nursery Coordinator";

async function addUser(pool: Pool) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Nell Manager', $2, true, 'hiring_manager', true, 'manage')
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), HM_EMAIL],
  );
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

async function decline(page: Page, url: string, choice: string) {
  await page.goto(url);
  await page.getByRole("button", { name: "Move ▾" }).click();
  await page.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  const dialog = page.getByTestId("move-dialog");
  await dialog.getByLabel(choice).check();
  await dialog.getByLabel("Reason").fill("Decided by the committee");
  await dialog.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("profile-outcome")).toBeVisible();
}

test("declined with nothing sent: not waiting on Home, said on the profile, and a message can still go", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a code" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await addUser(pool);

    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await phone.newPage();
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

    const noraUrl = await addCandidate(page, roleUrl, "Nora Quiet", "nora.quiet.e2e@example.org");
    const otisUrl = await addCandidate(page, roleUrl, "Otis Later", "otis.later.e2e@example.org");
    await decline(page, otisUrl, "Send it later, with the decision batch");
    await decline(page, noraUrl, "Don’t send anything");

    await expect(page.getByTestId("profile-no-message")).toContainText("Declined. No message sent, by choice · Nell Manager");
    await expect(page.getByTestId("decision-prompt")).toBeHidden();

    // Home still asks about the one left for the batch, and no longer about the other.
    await page.goto("/");
    const home = page.getByTestId("home-needs-you");
    await expect(home).toContainText("Otis Later was declined");
    await expect(home).not.toContainText("Nora Quiet");

    await page.goto(noraUrl);
    await page.getByTestId("profile-no-message").getByRole("button", { name: "Send a message after all" }).click();
    const send = page.getByTestId("send-message-dialog");
    await expect(send.getByLabel("Message", { exact: true })).toHaveValue(/^Hi Nora,\n/);
    expect(await emailsTo("nora.quiet.e2e@example.org")).toHaveLength(0);
    await send.getByRole("button", { name: "Send", exact: true }).click();
    await expect(send).toBeHidden();
    await openTab(page, "Activity");
    await sendHeldNow(page.getByTestId("message"));
    expect(await emailsTo("nora.quiet.e2e@example.org")).toHaveLength(1);
    await page.reload();
    await expect(page.getByTestId("profile-outcome")).toBeVisible();
    await expect(page.getByTestId("profile-no-message")).toHaveCount(0);
  } finally {
    await pool.end();
  }
});
