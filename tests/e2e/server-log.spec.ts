import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_SERVER_LOG } from "../../playwright.config";

/**
 * Launch-check item 9 (story 6.3 follow-up): an error a staff page re-throws is
 * logged by Next.js itself. Here a test-only trigger makes the roles home page's
 * query fail with a database error whose message holds a search term and an
 * email address, as a failed query's message can. The page re-throws it. The
 * server's log must show the error's kind and code (P0001) but never the term
 * or the address.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const TERM = "Zebulonquist";
const EMAIL = "zeb.leak-check@example.org";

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

const serverLog = () => readFile(E2E_SERVER_LOG, "utf8").catch(() => "");

test("a page error Next.js logs itself carries no search term or email address (item 9)", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, E2E_ADMIN_EMAIL);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(`CREATE OR REPLACE FUNCTION e2e_fail_role_list() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'refused while searching ${TERM} for ${EMAIL}'; END $$`);
    await pool.query(`CREATE TRIGGER e2e_fail_role_list BEFORE INSERT ON audit_event FOR EACH ROW
      WHEN (NEW.action = 'role.listed') EXECUTE FUNCTION e2e_fail_role_list()`);
    const before = (await serverLog()).length;

    await page.goto("/roles");

    // Positive control: the re-thrown error was logged, as its kind and Postgres code.
    await expect.poll(async () => (await serverLog()).slice(before), { timeout: 15_000 }).toContain("P0001");
    const logged = (await serverLog()).slice(before);
    expect(logged).toContain("DrizzleQueryError");
    expect(logged).not.toContain(TERM);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain("zeb.leak-check");
    expect(logged).not.toContain("Failed query: insert");
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS e2e_fail_role_list ON audit_event");
    await pool.query("DROP FUNCTION IF EXISTS e2e_fail_role_list()");
    await pool.end();
  }
});
