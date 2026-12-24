import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 18.2: Review, a role's new applicants one at a time. */

const HM_EMAIL = "rhea.review.e2e@example.org";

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

test("Review goes through a role's new applicants: rating stays, Skip and Move go on, Decline sends nothing, Back is safe", async ({ browser }) => {
  test.setTimeout(240_000);
  const seed = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await seed.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Rhea Review Manager', $2, true, 'hiring_manager', true, 'manage')
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );
  } finally {
    await seed.end();
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await signIn(page, HM_EMAIL);

  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  const dialog = page.getByTestId("new-role-dialog");
  const title = `Review role ${Date.now()}`;
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = page.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  const stamp = Date.now();
  for (const [i, name] of ["Ada First", "Ben Second", "Cy Third"].entries()) {
    await page.goto(`/roles/${roleId}`);
    await page.getByRole("button", { name: "+ Add candidate" }).first().click();
    const add = page.getByTestId("add-candidate-dialog");
    await add.getByLabel("Name").fill(name);
    await add.getByLabel("Email address").fill(`review${i}.${stamp}@example.org`);
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  }

  // From the role's menu; the oldest application comes first.
  await page.goto(`/roles/${roleId}`);
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Review new applicants" }).click();
  const name = page.getByTestId("review-name");
  const position = page.getByTestId("review-position");
  await expect(name).toHaveText("Ada First");
  await expect(position).toHaveText("1 of 3");
  const first = page.url();

  // A rating alone does not go on, and a reload shows the same person.
  await page.getByRole("button", { name: "Strong" }).click();
  await expect(page.getByRole("button", { name: "Strong" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(name).toHaveText("Ada First");
  await expect(position).toHaveText("1 of 3");

  // Move: no reason asked, the next person appears.
  await page.getByRole("button", { name: /^Move to / }).click();
  await expect(name).toHaveText("Ben Second");
  await expect(position).toHaveText("2 of 3");
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport();
  await expect(page.getByTestId("review-actions")).toBeInViewport();

  // Back shows the person already moved, with only the way on.
  await page.goBack();
  await expect(page).toHaveURL(first);
  await expect(page.getByTestId("review-decided")).toContainText("Already moved to");
  await expect(page.getByRole("button", { name: /^Move to / })).toHaveCount(0);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(name).toHaveText("Ben Second");

  // Decline through the usual dialog, with nothing sent.
  const before = (await emailsTo(`review1.${stamp}@example.org`)).length;
  await page.getByRole("button", { name: "Decline…" }).click();
  const decline = page.getByRole("dialog");
  await decline.getByLabel("Reason").fill("Test decline");
  await decline.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(name).toHaveText("Cy Third");
  await expect(position).toHaveText("3 of 3");
  expect((await emailsTo(`review1.${stamp}@example.org`)).length).toBe(before);

  // On a phone: two tabs, the actions fixed at the bottom, no sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Answers" }).click();
  await expect(page.getByRole("button", { name: "Strong" })).toBeVisible();
  await page.getByRole("tab", { name: "Answers" }).press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Resume" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("review-skip")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Skip the last one: the end says who is left and links to the board.
  await page.getByTestId("review-skip").click();
  await expect(page.getByTestId("review-done")).toContainText("1 person you skipped is still new.");
  await expect(page.getByRole("link", { name: "Open the board" })).toHaveAttribute("href", `/roles/${roleId}?view=board`);
  await context.close();
});
