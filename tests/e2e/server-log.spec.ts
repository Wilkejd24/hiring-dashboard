import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE, E2E_SERVER_LOG } from "../../playwright.config";

/**
 * Launch-check item 9 (story 6.3 follow-up): an error a staff page re-throws is
 * logged by Next.js itself. Here the role page gets a role id that is a search
 * term and an email address; Postgres refuses it as a uuid, and its message and
 * the query's values both hold that text. The server's log must show the
 * error's kind and code (22P02) but never the term or the address.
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
  await expect(page).toHaveURL(/\/$/);
}

const serverLog = () => readFile(E2E_SERVER_LOG, "utf8").catch(() => "");

test("a page error Next.js logs itself carries no search term or email address (item 9)", async ({ page }) => {
  await signIn(page, E2E_ADMIN_EMAIL);
  const before = (await serverLog()).length;

  const response = await page.goto(`/roles/${TERM}-${encodeURIComponent(EMAIL)}`);
  expect(response?.status()).toBe(500);

  // Positive control: the error was logged, as its kind and Postgres code.
  await expect.poll(async () => (await serverLog()).slice(before)).toContain("22P02");
  const logged = (await serverLog()).slice(before);
  expect(logged).not.toContain(TERM);
  expect(logged).not.toContain(EMAIL);
  expect(logged).not.toContain("zeb.leak-check");
  expect(logged).not.toContain("Failed query: select");
});
