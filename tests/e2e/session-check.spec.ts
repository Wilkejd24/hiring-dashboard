import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.12: the browser asks to slide its session at most hourly, and a refusal never waits for that. */

const EMAIL = "sky.check.e2e@example.org";

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    return (await readFile(E2E_EMAIL_FILE, "utf8"))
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
  await expect(page.getByRole("status")).toContainText("a sign-in link is on its way");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

test("one session check serves later page loads, and someone switched off is refused at once", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    // The first link asked for makes the admin, so this file also runs on its own.
    const adminContext = await browser.newContext();
    await signIn(await adminContext.newPage(), E2E_ADMIN_EMAIL);
    await adminContext.close();
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Sky Check', $2, true, 'staff', true) ON CONFLICT (email) DO UPDATE SET active = true`, [uuidv7(), EMAIL]);

    const context = await browser.newContext();
    const page = await context.newPage();
    let checks = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/auth/get-session")) checks += 1;
    });
    await signIn(page, EMAIL);
    await expect.poll(() => page.evaluate(() => Number(window.localStorage.getItem("hd-session-due")) - Date.now())).toBeGreaterThan(0);
    expect(checks).toBe(1);

    for (const path of ["/", "/my-tasks", "/"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(checks).toBe(1);

    await pool.query(`UPDATE "user" SET active = false WHERE email = $1`, [EMAIL]);
    await page.goto("/");
    await expect(page).toHaveURL(/\/sign-in$/);
    await context.close();
  } finally {
    await pool.end();
  }
});
