// Signs a browser spec's page in with the link from the email.
import { expect, type Page } from "@playwright/test";
import { emailsTo } from "./outbox";

async function open(page: Page, email: string, confirmation: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(confirmation);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Ends wherever signing in lands. */
export const signIn = (page: Page, email: string) => open(page, email, "a sign-in link is on its way");

/** Checks the whole confirmation, then goes to the Roles list. */
export async function signInToRoles(page: Page, email: string) {
  await open(page, email, "If that address belongs to a staff account, a sign-in link is on its way.");
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}
