import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.12: the page before stays up until the new one is ready, and a press never looks like it did nothing. */

async function linksFor(address: string): Promise<string[]> {
  const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
}

async function signIn(page: Page, email: string) {
  const before = (await linksFor(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await linksFor(email)).length).toBeGreaterThan(before);
  const link = (await linksFor(email)).at(-1)!;
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await page.goto(link))?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

/** Holds every page asked for by a press (not a prefetch) for this long. */
async function slow(page: Page, ms: number) {
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => {});
  });
}

for (const [screen, viewport, menuName, entry, heading] of [
  ["a laptop", { width: 1280, height: 800 }, "Main", /^Settings/, "Settings"],
  ["a phone", { width: 390, height: 844 }, "Sections", /^Hiring/, /^(Good (morning|afternoon|evening))/],
] as const) {
  test(`a slow page keeps the one before and says it is coming, on ${screen}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page, E2E_ADMIN_EMAIL);
    await page.goto("/", { waitUntil: "networkidle" });
    await slow(page, 3_000);

    const link = page.getByRole("navigation", { name: menuName }).getByRole("link", { name: entry });
    await link.focus();
    await page.keyboard.press("Enter");

    // At once: the entry is marked as pressed, and the page before is all still there, still the current one. On a
    // phone the bar is the new module's own by then, so the mark is on its first tab.
    const marked = screen === "a phone" ? page.getByRole("navigation", { name: menuName }).locator("a[data-pressed]") : link;
    await expect(marked).toHaveAttribute("data-pressed", "true", { timeout: 1_000 });
    await expect(marked).not.toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("home")).toBeVisible();
    // After a moment: the mark, the words for a screen reader, and the content marked busy.
    await expect(marked.getByTestId("link-working")).toBeVisible({ timeout: 2_000 });
    await expect(page.getByTestId("page-change-status")).toHaveText("Loading the page");
    await expect(page.locator("main")).toHaveAttribute("aria-busy", "true");
    await expect(page.getByTestId("home")).toBeVisible();
    await expectNoSeriousA11yIssues(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading, { timeout: 8_000 });
    await expect(page.getByTestId("home")).toHaveCount(0);
    await expect(page.locator("[data-pressed]")).toHaveCount(0);
    await expect(page.getByTestId("link-working")).toHaveCount(0);
    await expect(page.getByTestId("page-change-status")).toHaveText("");
    await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true");
    await context.close();
  });
}

test("a link inside a page gets the same sign, and a second press takes over", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  await page.goto("/settings", { waitUntil: "networkidle" });
  await slow(page, 3_000);

  const inPage = page.locator("main").getByRole("link").first();
  await inPage.click();
  await expect(inPage.getByTestId("link-working")).toBeVisible({ timeout: 2_000 });

  const home = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home", exact: true });
  await home.click();
  await expect(home).toHaveAttribute("data-pressed", "true", { timeout: 1_000 });
  await expect(page).toHaveURL(/\/$/, { timeout: 8_000 });
  await expect(page.getByTestId("home")).toBeVisible();
  await expect(page.getByTestId("link-working")).toHaveCount(0);
  await page.context().close();
});

test("the menu keeps its mark when the press is on a link inside the page", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  await page.goto("/settings", { waitUntil: "networkidle" });
  await slow(page, 3_000);
  const menu = page.getByRole("navigation", { name: "Main" });
  const settings = menu.getByRole("link", { name: "Settings", exact: true });
  await expect(settings).toHaveAttribute("data-selected", "true");

  const inPage = page.locator("main").getByRole("link").first();
  await inPage.click();
  await expect(inPage.getByTestId("link-working")).toBeVisible({ timeout: 2_000 });
  await expect(settings).toHaveAttribute("data-selected", "true");
  await expect(menu.locator("[data-pressed]")).toHaveCount(0);
  await page.context().close();
});

test("with no connection a press does not look dead", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  await page.goto("/", { waitUntil: "networkidle" });
  await context.setOffline(true);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings" }).click();

  await expect(page.getByTestId("offline-notice")).toContainText("No connection");
  await expect(page.getByTestId("home")).toBeVisible();

  await context.setOffline(false);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page.getByTestId("offline-notice")).toHaveCount(0);
  await context.close();
});
