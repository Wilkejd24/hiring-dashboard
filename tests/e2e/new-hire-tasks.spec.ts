import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { recordHireDialog } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";

/**
 * Epic 8 story 8.6 (E08-REQ-40..46): the new hire does their own tasks on an iPhone-sized screen (acknowledge,
 * upload a photo, give an address and an emergency contact), and the hiring manager sees them on the profile.
 * Synthetic people only. The welcome page that lists the tasks is story 8.5, so the test opens each task screen.
 */

const HM_EMAIL = "wren.hire.tasks.hm@example.org";
const HIRE_EMAIL = "tess.newhire.e2e@example.org";
const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const ADDRESS = "17 Quillfeather Lane";

async function emailsTo(address: string) {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; text: string }).filter((m) => m.to === address);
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
  await page.goto("/roles");
}

test("the new hire acknowledges, uploads and gives details on an iPhone; the hiring manager sees them", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), "Wren Hiretasks", HM_EMAIL],
    );
    const hm = await (await browser.newContext()).newPage();
    await signIn(hm, HM_EMAIL);
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("New hire tasks role");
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
    await add.getByLabel("Name").fill("Tess Newhire");
    await add.getByLabel("Email address").fill(HIRE_EMAIL);
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: "Tess Newhire", level: 1 })).toBeVisible();
    const profileUrl = hm.url();
    await recordHireDialog(hm, { closeRole: false });
    await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
    await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();
    const section = await openOnboarding(hm);
    const person = hm.url();
    await section.getByRole("button", { name: "Start onboarding…" }).click();
    await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click();
    await expect(section.getByTestId("onboarding-task")).toHaveCount(9);

    // The welcome page is story 8.5: here a personal link and one extra Upload task are made directly.
    const applicationId = profileUrl.match(/applications\/([0-9a-f-]{36})/)![1];
    const token = randomBytes(32).toString("base64url");
    await pool.query(`INSERT INTO applicant_link (id, application_id, token_hash, created_at) VALUES ($1, $2, $3, now())`, [
      uuidv7(),
      applicationId,
      createHash("sha256").update(token).digest("hex"),
    ]);
    const onboardingId = (await pool.query(`SELECT id FROM onboarding WHERE application_id = $1`, [applicationId])).rows[0].id as string;
    const uploadId = uuidv7();
    await pool.query(
      `INSERT INTO onboarding_task (id, onboarding_id, position, title, assignee_kind, hire_task_kind, due_date) VALUES ($1, $2, 99, 'Photo for your badge', 'new_hire', 'upload', current_date)`,
      [uploadId, onboardingId],
    );
    // Something to read, or the starter handbook task can't be ticked.
    await pool.query(`UPDATE onboarding_task SET details = 'Ask at the office for a copy.' WHERE onboarding_id = $1 AND title = 'Staff handbook acknowledged'`, [onboardingId]);
    const taskId = async (title: string) => (await pool.query(`SELECT id FROM onboarding_task WHERE onboarding_id = $1 AND title = $2`, [onboardingId, title])).rows[0].id as string;

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await context.addCookies([{ name: "hd_applicant", value: token, url: E2E_BASE_URL }]);
    const phone = await context.newPage();
    const noSideways = async () => expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // E08-REQ-40: acknowledge.
    await phone.goto(`/my/welcome-tasks/${await taskId("Staff handbook acknowledged")}`);
    await expect(phone.getByTestId("welcome-task-title")).toHaveText("Staff handbook acknowledged");
    await noSideways();
    await phone.getByTestId("acknowledge-submit").click();
    await expect(phone.getByText("Tick the box to say you have read it.")).toBeVisible();
    await phone.getByTestId("acknowledge-check").check();
    await phone.getByTestId("acknowledge-submit").click();
    await expect(phone.getByTestId("task-done")).toBeVisible();

    // E08-REQ-41: upload a photo.
    await phone.goto(`/my/welcome-tasks/${uploadId}`);
    await noSideways();
    await phone.getByTestId("upload-file").setInputFiles({ name: "badge.png", mimeType: "image/png", buffer: PNG });
    await phone.getByTestId("upload-submit").click();
    await expect(phone.getByTestId("task-done")).toContainText("badge.png");

    // E08-REQ-42, 43: the details, with a missing field named first.
    await phone.goto(`/my/welcome-tasks/${await taskId("Emergency contact")}`);
    await noSideways();
    expect((await phone.getByTestId("d-address-line1").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await phone.getByTestId("details-submit").click();
    await expect(phone.getByText("Enter your street address.")).toBeVisible();
    await phone.getByTestId("d-address-line1").fill(ADDRESS);
    await phone.getByTestId("d-address-city").fill("Testville");
    await phone.getByTestId("d-address-region").fill("TS");
    await phone.getByTestId("d-address-postalCode").fill("00000");
    await phone.getByTestId("d-emergency-name").fill("Orsolya Tarnowski");
    await phone.getByTestId("d-emergency-relationship").fill("Sister");
    await phone.getByTestId("d-emergency-phone").fill("555 010 4242");
    await phone.getByTestId("details-submit").click();
    await expect(phone.getByTestId("task-done")).toBeVisible();
    // Corrected later: the form comes back filled.
    await phone.reload();
    await expect(phone.getByTestId("d-address-line1")).toHaveValue(ADDRESS);

    // Another hire's task id is a 404.
    expect((await phone.goto(`/my/welcome-tasks/${uuidv7()}`))?.status()).toBe(404);

    // The details are sealed in the database.
    const stored = (await pool.query(`SELECT encode(sealed, 'escape') AS s FROM new_hire_details WHERE onboarding_id = $1`, [onboardingId])).rows[0].s as string;
    expect(stored).not.toContain(ADDRESS);

    // E08-REQ-44: the hiring manager sees them on the person page (story 20.2), with the tasks Done.
    await hm.goto(person);
    const submitted = hm.getByTestId("onboarding-submissions");
    await expect(submitted.getByTestId("submitted-address")).toContainText(ADDRESS);
    await expect(submitted.getByTestId("submitted-contact")).toContainText("Orsolya Tarnowski");
    await expect(submitted.getByTestId("submitted-uploads")).toContainText("badge.png");
    await expect(submitted.getByTestId("submitted-acknowledged")).toBeVisible();
    await context.close();
  } finally {
    await pool.end();
  }
});
