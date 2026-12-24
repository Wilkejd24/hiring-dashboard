import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Epic 16 story 7: "@" in a note and a reply, by keyboard and by touch, and the mentioned interviewer finds it. */

const HM_EMAIL = "mo.mentions.e2e@example.org";

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Captured).filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

const IVY = "ivy.mentions.e2e@example.org";

test("mention by keyboard and by tap, reply, and the mentioned person opens it", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    for (const [email, name, role] of [
      [HM_EMAIL, "Mo Manager", "hiring_manager"],
      [IVY, "Ivy Mentioned", "interviewer"],
    ]) {
      await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role]);
    }
  } finally {
    await pool.end();
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, HM_EMAIL);
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  const dialog = page.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(`Mention role ${Date.now()}`);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = page.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  await page.goto(`/roles/${roleId}`);
  await page.getByRole("button", { name: "+ Add candidate" }).first().click();
  const add = page.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Milo Mention");
  await add.getByLabel("Email address").fill("milo.mention.e2e@example.org");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: "Milo Mention", level: 1 })).toBeVisible();

  // Keyboard, inside the dialog: Escape closes only the list; Enter picks.
  await page.getByTestId("action-note").click();
  const note = page.getByTestId("note-dialog");
  const field = note.getByLabel("Write a note");
  await field.pressSequentially("Please look @ivy");
  await expect(note.getByRole("option", { name: "Ivy Mentioned" })).toBeVisible();
  await field.press("Escape");
  await expect(note.getByRole("listbox")).toHaveCount(0);
  await expect(note).toBeVisible();
  await field.pressSequentially(" and @iv");
  await field.press("Enter");
  await expect(field).toHaveValue("Please look @ivy and @Ivy Mentioned ");
  await note.getByRole("button", { name: "Save note" }).click();
  await expect(note).toBeHidden();

  // Touch, in a reply.
  const card = page.getByTestId("notes-card");
  await card.getByRole("button", { name: "Reply to your note" }).tap();
  const reply = card.getByLabel("Write a reply");
  await reply.pressSequentially("Also @Iv");
  await card.getByRole("option", { name: "Ivy Mentioned" }).tap();
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("Also @Ivy Mentioned ");
  await card.getByRole("button", { name: "Save reply" }).tap();
  await expect(card.getByTestId("reply-body")).toHaveText("Also @Ivy Mentioned");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(async () => (await emailsTo(IVY)).filter((m) => m.text.includes("mentioned you")).length).toBe(2);
  await context.close();

  const ivyContext = await browser.newContext();
  const ivy = await ivyContext.newPage();
  await signIn(ivy, IVY);
  await ivy.goto("/roles");
  const rows = ivy.getByTestId("mention-row");
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("link").click();
  await expect(ivy.getByRole("heading", { name: "Milo Mention", level: 1 })).toBeVisible();
  await expect(ivy.getByTestId("reply-body")).toBeVisible();
  await expect
    .poll(async () => {
      await ivy.goto("/roles");
      return ivy.getByTestId("mention-row").count();
    })
    .toBe(0);
  await ivyContext.close();
});
