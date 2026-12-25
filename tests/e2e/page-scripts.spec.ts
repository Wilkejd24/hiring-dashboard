import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 19.12: the guard. A page's scripts may not quietly grow. Kilobytes gzipped of every script the page's own load
 * asks for, the staff frame's included, fetched ahead not. Raise a number only on purpose, and say in the pull request
 * why the page has to send more. Lower it when a change sends less. CI does not build the app, so this runs with the
 * browser specs.
 */
const LIMITS: Record<string, number> = { "/": 226, "/today": 225, "/roles": 186, "/receipts": 234, "/communications": 190, "/settings": 186 };

async function linksFor(address: string): Promise<string[]> {
  const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
}

async function signIn(page: Page) {
  const before = (await linksFor(E2E_ADMIN_EMAIL)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await linksFor(E2E_ADMIN_EMAIL)).length).toBeGreaterThan(before);
  const link = (await linksFor(E2E_ADMIN_EMAIL)).at(-1)!;
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await page.goto(link))?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

test("each page's scripts stay within their limit", async ({ browser }) => {
  test.setTimeout(180_000);
  const signedIn = await (await browser.newContext()).newPage();
  await signIn(signedIn);
  const storageState = await signedIn.context().storageState();

  const took: Record<string, number> = {};
  for (const address of Object.keys(LIMITS)) {
    // A browser with nothing cached, so every script of the page is asked for.
    const context = await browser.newContext({ storageState });
    const page = await context.newPage();
    const sizes: Promise<number>[] = [];
    page.on("response", (r) => void (r.request().resourceType() === "script" && sizes.push(r.body().then((body) => gzipSync(body).length))));
    await page.goto(address, { waitUntil: "networkidle" });
    await expect(page).toHaveURL(new RegExp(`${address}$`));
    took[address] = Math.round((await Promise.all(sizes)).reduce((a, b) => a + b, 0) / 1024);
    await context.close();
  }
  for (const [address, limit] of Object.entries(LIMITS)) {
    expect.soft(took[address], `${address}: ${took[address]} kB of script, the limit is ${limit}`).toBeLessThanOrEqual(limit);
    expect.soft(took[address], `${address}: ${took[address]} kB, far under the limit of ${limit}: lower it`).toBeGreaterThan(limit * 0.8);
  }
});
