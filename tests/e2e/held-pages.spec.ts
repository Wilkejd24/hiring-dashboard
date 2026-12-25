import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.12: a menu page someone has been on shows at once on return, as a picture, while the page is asked for. */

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

test("a page been on shows at once, its links work, the rest waits, and a change or sign-out drops it", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await (await browser.newContext()).newPage();
  await signIn(page);

  /** While `slow`, a page is asked for and not answered. */
  let slow = false;
  let asked: (() => void)[] = [];
  await page.route("**/*", async (route) => {
    if (slow && route.request().headers()["rsc"]) await new Promise<void>((answer) => asked.push(answer));
    await route.continue().catch(() => {});
  });
  const answer = () => {
    slow = false;
    asked.forEach((a) => a());
    asked = [];
  };
  const held = page.locator("[data-held]");
  const to = (name: string) => page.locator("aside").getByRole("link", { name, exact: true }).click();
  const at = async (path: string, title: string | RegExp) => {
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator("main h1")).toContainText(title);
  };

  await page.goto("/", { waitUntil: "networkidle" });
  await to("Settings");
  await at("/settings", "Settings");
  await expect(held, "nothing kept of a page never been on").toHaveCount(0);
  await to("Receipts");
  await at("/receipts", "Receipts");

  // Back to Settings, the answer held up: the picture is there, and says after a moment that it is updating.
  slow = true;
  await to("Settings");
  await expect(held.locator("h1")).toContainText("Settings");
  await expect(page).toHaveURL(/\/receipts$/);
  await expect(page.getByRole("status").filter({ hasText: "Updating" })).toBeVisible();
  // Nothing in the picture is found twice, and what would act on it waits.
  await expect(page.locator("main h1")).toHaveCount(1);
  answer();
  await at("/settings", "Settings");
  await expect(held).toHaveCount(0);

  // A link in the picture works at once.
  await to("Receipts");
  await at("/receipts", "Receipts");
  slow = true;
  await to("Settings");
  await expect(held).toBeVisible();
  slow = false;
  await held.locator('a[href="/settings/users"]').first().click();
  answer();
  await expect(page).toHaveURL(/\/settings\/users$/);
  await expect(held).toHaveCount(0);

  // A button that opens something waits for the page, says so, and is then pressed for the person.
  await to("Receipts");
  await at("/receipts", "Receipts");
  await to("Settings");
  await at("/settings", "Settings");
  slow = true;
  await to("Receipts");
  const add = held.locator("main button, button").filter({ hasText: /add/i }).first();
  await add.click();
  await expect(add.locator(".ui-working")).toHaveCount(1);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  answer();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await expect(held).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await to("Settings");
  await at("/settings", "Settings");

  // A request that is not a read drops what was kept.
  await to("Receipts");
  await at("/receipts", "Receipts");
  await to("Settings");
  await at("/settings", "Settings");
  await page.evaluate(() => fetch("/api/nothing-here", { method: "POST" }).catch(() => {}));
  slow = true;
  await to("Receipts");
  await page.waitForTimeout(300);
  await expect(held).toHaveCount(0);
  answer();
  await at("/receipts", "Receipts");

  // Signed out, then signed in again in the same tab: nothing kept from before.
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/sign-in/);
  await expect(held).toHaveCount(0);
  await signIn(page);
  await page.goto("/", { waitUntil: "networkidle" });
  slow = true;
  await to("Settings");
  await page.waitForTimeout(300);
  await expect(held).toHaveCount(0);
  answer();
});
