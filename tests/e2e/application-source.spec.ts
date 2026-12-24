import { fillContact, openApplication } from "./apply-contact";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab } from "./profile-tabs";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "source.manager@example.org";
const FIXTURES = ".data/e2e-fixtures";
const RESUME = "Quillon resume.pdf";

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
  await page.goto("/roles");
}

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}


test("application source: tagged links, referrer fallback, staff see and edit the label", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Source Manager', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`, [uuidv7(), HM_EMAIL]);

  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createOpenRole(hm, "Source Worship Leader");
  await pool.query(`UPDATE role SET takes_applications = true, public_description = 'Leads worship.' WHERE id = $1`, [roleId]);
  await mkdir(FIXTURES, { recursive: true });
  await writeFile(`${FIXTURES}/${RESUME}`, Buffer.from("%PDF-1.4\n% resume\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));

  const sourceOf = async (email: string) => (await pool.query(`SELECT a.source FROM application a JOIN person p ON p.id = a.person_id WHERE p.email = $1`, [email])).rows.map((r) => r.source as string | null)[0] ?? null;

  // Opens `entry`, optionally moves to the job (same tab), applies as `email`.
  async function applyAs(email: string, entry: string, options: { referer?: string; viaList?: boolean } = {}) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(entry, options.referer ? { referer: options.referer } : undefined);
    if (options.viaList) {
      await page.getByRole("link", { name: /Source Worship Leader/ }).first().click();
      await expect(page).toHaveURL(new RegExp(`/jobs/${roleId}`));
    }
    await openApplication(page);
    await fillContact(page, "Source Person", email);
    await page.getByLabel("Resume").setInputFiles(`${FIXTURES}/${RESUME}`);
    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page.getByTestId("apply-thanks")).toBeVisible();
    await context.close();
  }

  // E13-REQ-01: utm_source, precedence, carrying a source from the list to a job.
  await applyAs("utm@example.org", `/jobs/${roleId}?utm_source=Google_Jobs_Apply`);
  expect(await sourceOf("utm@example.org")).toBe("Google");
  await applyAs("both@example.org", `/jobs/${roleId}?source=indeed&utm_source=linkedin`);
  expect(await sourceOf("both@example.org")).toBe("Indeed");
  await applyAs("carry@example.org", "/jobs?source=linkedin", { viaList: true });
  expect(await sourceOf("carry@example.org")).toBe("LinkedIn");
  await applyAs("odd@example.org", `/jobs/${roleId}?source=Weekly-Bulletin%3Cb%3E`);
  expect(await sourceOf("odd@example.org")).toBe("Other (weekly-bulletinb)");

  // E13-REQ-02: the referring site, only when the link has no source.
  await applyAs("ref@example.org", `/jobs/${roleId}`, { referer: "https://www.indeed.com/viewjob" });
  expect(await sourceOf("ref@example.org")).toBe("Indeed");
  await applyAs("tagwins@example.org", `/jobs/${roleId}?source=email`, { referer: "https://www.indeed.com/viewjob" });
  expect(await sourceOf("tagwins@example.org")).toBe("Email");
  await applyAs("unknown@example.org", `/jobs/${roleId}`, { referer: "https://example.org/" });
  expect(await sourceOf("unknown@example.org")).toBeNull();
  expect((await pool.query(`SELECT 1 FROM person WHERE email = $1`, ["unknown@example.org"])).rowCount).toBe(1);

  // E13-REQ-03: a plain link, no referrer, no source.
  await applyAs("plain@example.org", `/jobs/${roleId}`);
  expect(await sourceOf("plain@example.org")).toBeNull();
  expect((await pool.query(`SELECT 1 FROM person WHERE email = $1`, ["plain@example.org"])).rowCount).toBe(1);

  // E13-REQ-04: staff see the label on the profile and can edit it.
  const row = (await pool.query(`SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.email = 'both@example.org'`)).rows[0];
  await hm.goto(`/roles/${roleId}/applications/${row.id}`);
  await openTab(hm, "Application");
  await expect(hm.getByTestId("details-card")).toContainText("Indeed");
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitem", { name: "Edit details" }).click();
  await hm.getByLabel("Source").fill("Referral");
  await hm.getByRole("button", { name: "Save" }).click();
  await expect(hm.getByTestId("details-card")).toContainText("Referral");
  expect(await sourceOf("both@example.org")).toBe("Referral");
  // Other specs expect to be the only listed role and the only "not opened" candidates.
  await pool.query(`UPDATE application SET first_opened_at = now() WHERE role_id = $1 AND first_opened_at IS NULL`, [roleId]);
  await pool.query(`UPDATE role SET takes_applications = false WHERE id = $1`, [roleId]);
  await pool.end();
});
