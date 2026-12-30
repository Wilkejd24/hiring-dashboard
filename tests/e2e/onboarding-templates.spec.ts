import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Epic 8, story 8.3 (E08-REQ-14..21): keep the onboarding checklist templates under Settings → Onboarding. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "olive.onboarding@example.org";
const IAN_EMAIL = "ian.onboarding@example.org";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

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
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

const rows = (page: Page) => page.getByTestId("onboarding-task-row");
const titles = async (page: Page) => (await page.getByTestId("onboarding-task-title").allTextContents()).map((t) => t.trim());

test("the hiring manager edits the starter template, adds a minors-only task with a PDF, and retires and restores a copy; an interviewer is refused", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });

  // The first link request creates the admin only while there are no users (see roles.spec.ts).
  if ((await pool.query(`SELECT 1 FROM "user"`)).rowCount === 0) {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a code" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  }
  await addUser(pool, HM_EMAIL, "Olive Onboarding", "hiring_manager");
  await addUser(pool, IAN_EMAIL, "Ian Interviewer", "interviewer");

  const hm = await (await browser.newContext()).newPage();
  await signIn(hm, HM_EMAIL);

  // Its group on the Settings page, then the list of Onboarding's settings beside it.
  await hm.goto("/settings");
  await hm.getByRole("main").getByRole("link", { name: /^Steps/ }).click();
  await expect(hm).toHaveURL(/\/settings\/onboarding$/);
  const tabs = hm.getByRole("navigation", { name: "Onboarding settings" });
  await expect(tabs.getByRole("link")).toHaveText(["Steps", "Good to know"]);
  await expect(tabs.getByRole("link", { name: "Steps" })).toHaveAttribute("aria-current", "page");
  await expect(hm.getByRole("heading", { name: "Steps", level: 2 })).toBeVisible();

  // E08-REQ-20: the starter template, with its 10 tasks, two waiting for a file.
  const active = hm.getByTestId("active-onboarding-templates");
  const starter = active.getByTestId("onboarding-template-row").filter({ hasText: "New staff member" });
  await expect(starter).toContainText("10 steps, from two weeks before to the first 90 days");
  await expect(starter).toContainText("2 steps need a file");
  await starter.getByTestId("onboarding-template-name").click();
  await expect(hm.getByTestId("onboarding-template-title")).toHaveText("New staff member");
  expect(await titles(hm)).toEqual([
    "Send the welcome",
    "Prepare the workspace and keys",
    "Church email account",
    "Staff handbook acknowledged",
    "Emergency contact",
    "Child-safety policy acknowledged",
    "First-day welcome",
    "30-day check-in",
    "60-day check-in",
    "90-day check-in",
  ]);
  await expect(rows(hm).first()).toContainText("14 days before the start date");
  await expect(rows(hm).nth(5)).toContainText("Only if the role works with minors");
  await expect(rows(hm).nth(3)).toContainText("Needs a file");

  // Edit a task of the starter.
  await rows(hm).filter({ hasText: "Church email account" }).getByRole("button", { name: "Edit" }).click();
  const dialog = hm.getByTestId("task-dialog");
  await dialog.getByLabel("Title").fill("Church email and calendar");
  await dialog.getByRole("button", { name: "Save task" }).click();
  await expect(dialog).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Task saved");
  await expect.poll(() => titles(hm)).toContain("Church email and calendar");

  // E08-REQ-19: move it up among the −3 tasks.
  await hm.getByRole("button", { name: "Move Church email and calendar up" }).click();
  await expect.poll(async () => (await titles(hm)).slice(1, 3)).toEqual(["Church email and calendar", "Prepare the workspace and keys"]);
  await expect(hm.getByRole("button", { name: "Move Send the welcome up" })).toBeDisabled();
  await expect(hm.getByRole("button", { name: "Move Send the welcome down" })).toBeDisabled(); // alone on its due day

  // E08-REQ-16: a due day of 91 is refused with the range; nothing is sent.
  await hm.getByRole("button", { name: "+ Add task" }).click();
  await dialog.getByLabel("Title").fill("Sign the safeguarding code");
  await dialog.getByLabel("Due day, from the start date").fill("91");
  await dialog.getByLabel("New hire").check();
  await dialog.getByLabel("Read and acknowledge").check();
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Enter a whole number of days from -60 to 90.");
  await expect(dialog).toBeVisible();

  // E08-REQ-18: a 30 MB file is refused in the browser, by the 25 MB document rule, before any upload.
  await dialog.getByLabel("Due day, from the start date").fill("-2");
  await dialog.locator("#task-file-input").setInputFiles({ name: "Big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(30 * 1024 * 1024, 1) });
  await expect(dialog.locator("#task-file-error")).toHaveText("Larger than the 25 MB limit.");
  await expect(dialog.getByTestId("task-file-name")).toHaveCount(0);
  // A file that is not really a PDF is refused by the server after the browser's check.
  await dialog.locator("#task-file-input").setInputFiles({ name: "Fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
  await expect(dialog.locator("#task-file-error")).toContainText("isn't really a PDF");

  // E08-REQ-17, 18: the minors-only task keeps a real PDF.
  await dialog.locator("#task-file-input").setInputFiles({ name: "Safeguarding code.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(dialog.getByTestId("task-file-name")).toHaveText("Safeguarding code.pdf");
  await dialog.getByLabel("Only if the role works with minors").check();
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog).toBeHidden();
  await expect(hm.getByTestId("saved-message")).toHaveText("Task added");
  const added = rows(hm).filter({ hasText: "Sign the safeguarding code" });
  await expect(added).toContainText("2 days before the start date");
  await expect(added).toContainText("New hire · Read and acknowledge");
  await expect(added).toContainText("Only if the role works with minors");
  await expect(added).toContainText("Safeguarding code.pdf");
  await expect(added).not.toContainText("Needs a file");
  // It sorts by due day: after the −3 tasks, before the start date.
  const order = await titles(hm);
  expect(order.indexOf("Sign the safeguarding code")).toBeGreaterThan(order.indexOf("Child-safety policy acknowledged"));
  expect(order.indexOf("Sign the safeguarding code")).toBeLessThan(order.indexOf("First-day welcome"));

  // A phone-width check (the iPhone check, in Chromium's emulation; Safari itself is a person step).
  await hm.setViewportSize({ width: 390, height: 844 });
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await hm.getByRole("button", { name: "+ Add task" }).click();
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await hm.setViewportSize({ width: 1280, height: 720 });

  // E08-REQ-15, 21: a copy of the starter; retire and restore it. Retired ones leave the active list.
  await hm.goto("/settings/onboarding");
  await hm.getByRole("button", { name: "+ New template" }).click();
  const create = hm.getByTestId("new-onboarding-template-dialog");
  await create.getByRole("button", { name: "Add template" }).click();
  await expect(create.getByRole("alert")).toContainText("Enter a name.");
  await create.getByLabel("Name").fill("new staff member");
  await create.getByRole("button", { name: "Add template" }).click();
  await expect(create.getByRole("alert")).toContainText("A template with this name already exists.");
  await create.getByLabel("Name").fill("Summer interns");
  await create.getByLabel("Start from").selectOption({ label: "A copy of New staff member" });
  await create.getByRole("button", { name: "Add template" }).click();
  await expect(hm).toHaveURL(/\/settings\/onboarding\/[0-9a-f-]{36}$/);
  await expect(hm.getByTestId("onboarding-template-title")).toHaveText("Summer interns");
  await expect(rows(hm)).toHaveCount(11);

  await hm.getByRole("button", { name: "Rename" }).click();
  await hm.getByTestId("rename-onboarding-template-dialog").getByLabel("Name").fill("Summer interns 2027");
  await hm.getByTestId("rename-onboarding-template-dialog").getByRole("button", { name: "Save name" }).click();
  await expect(hm.getByTestId("onboarding-template-title")).toHaveText("Summer interns 2027");

  await hm.goto("/settings/onboarding");
  const copyRow = hm.getByTestId("onboarding-template-row").filter({ hasText: "Summer interns 2027" });
  await copyRow.getByRole("button", { name: "Retire Summer interns 2027" }).click();
  const retired = hm.getByTestId("retired-onboarding-templates");
  await expect(retired).toContainText("Summer interns 2027");
  await expect(hm.getByTestId("active-onboarding-templates")).not.toContainText("Summer interns 2027");
  await retired.getByRole("button", { name: "Restore Summer interns 2027" }).click();
  await expect(hm.getByTestId("active-onboarding-templates")).toContainText("Summer interns 2027");
  await expect(hm.getByTestId("retired-onboarding-templates")).toHaveCount(0);

  // E08-REQ-14: an interviewer sees no tab, and the page refuses them.
  const ian = await (await browser.newContext()).newPage();
  await signIn(ian, IAN_EMAIL);
  await ian.goto("/settings/onboarding");
  await expect(ian.getByTestId("refused")).toContainText("Not allowed");
  await expect(ian.getByRole("heading", { name: "Onboarding", level: 1 })).toHaveCount(0);
  const refusals = await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE outcome = 'refused' AND action = 'onboarding.template.listed'`);
  expect(refusals.rows[0].n).toBeGreaterThan(0);
  const upload = await ian.request.post("/settings/onboarding/files", { headers: { origin: new URL(ian.url()).origin }, multipart: { file: { name: "x.pdf", mimeType: "application/pdf", buffer: PDF } } });
  expect(upload.status()).toBe(403);
  await pool.end();
});
