import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 7.6 (E07-REQ-76..82): the Needs you home for a manager, and /roles for an interviewer. */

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

test("a manager lands on Needs you with a new candidate and its action; the nav starts with Needs you", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const admin = await context.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);

  // A role with one new candidate (New: first stage, no rating, no note).
  await admin.goto("/roles");
  await admin.getByRole("button", { name: "+ New role" }).click();
  const dialog = admin.getByTestId("new-role-dialog");
  const title = `Needs you role ${Date.now()}`;
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(admin).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = admin.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await admin.getByRole("button", { name: "Role status ▾" }).click();
  await admin.getByRole("menuitem", { name: "Open role…" }).click();
  await admin.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(admin.getByTestId("role-status").first()).toHaveText("Open");
  await admin.goto(`/roles/${roleId}`);
  await admin.getByRole("button", { name: "+ Add candidate" }).first().click();
  const add = admin.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Nina Needs");
  await add.getByLabel("Email address").fill("nina.needs.e2e@example.org");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(admin.getByRole("heading", { name: "Nina Needs", level: 1 })).toBeVisible();

  // E07-REQ-76, 77, 78: / shows Needs you, grouped by role, with the person, a chip and an action.
  await admin.goto("/");
  await expect(admin.getByRole("heading", { name: "Needs you", level: 1 })).toBeVisible();
  const group = admin.getByTestId("needs-you-group").filter({ hasText: title });
  await expect(group.getByTestId("needs-you-count")).toHaveText("1 active · 1 need you");
  const row = group.getByTestId("needs-you-row").filter({ hasText: "Nina Needs" });
  await expect(row.getByTestId("needs-you-chip")).toHaveText("New");
  await expect(row.getByTestId("needs-you-action")).toHaveText("Open profile");

  // E07-REQ-82: Needs you is the first navigation item.
  await expect(admin.getByRole("navigation", { name: "Main" }).getByRole("link").first()).toHaveText("Needs you");

  // E07-REQ-66 note: nothing on the page is a rating or a score.
  await expect(admin.getByTestId("needs-you-row").first()).not.toContainText(/top candidate|strong|maybe/i);

  // No sideways scroll on a phone (E07-REQ-70 spirit, D6).
  await admin.setViewportSize({ width: 390, height: 844 });
  expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.close();
});
