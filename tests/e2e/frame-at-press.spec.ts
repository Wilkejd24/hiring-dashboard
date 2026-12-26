import { readFile } from "node:fs/promises";
import { expect, test, type Page, type Route } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.12: the whole frame changes at the press, before the page has answered, and goes back in one step. */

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

/** Holds every page asked for by a press until `answer` is called. */
async function holdBack(page: Page) {
  const held: Route[] = [];
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) return void held.push(route);
    await route.continue().catch(() => {});
  });
  return async () => {
    await page.unroute("**/*");
    for (const route of held.splice(0)) await route.continue().catch(() => {});
  };
}

/** The frame's colors and the page's own, as they are now. */
const colors = (page: Page) =>
  page.evaluate(() => ({ frame: getComputedStyle(document.querySelector("header[data-frame]")!).getPropertyValue("--frame-bg").trim(), page: getComputedStyle(document.querySelector("main")!).getPropertyValue("--accent").trim() }));

const RECEIPTS = "#A65A31";

for (const [screen, viewport, menu] of [
  ["a laptop", { width: 1280, height: 800 }, "Main"],
  ["a phone", { width: 390, height: 844 }, "Sections"],
] as const) {
  test(`the frame changes at the press, before the page answers, on ${screen}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page);
    await page.goto("/", { waitUntil: "networkidle" });
    const before = await colors(page);
    const top = async () => (await page.locator("main").boundingBox())!.y;
    const at = await top();
    const bar = page.getByRole("navigation", { name: menu });
    const press = (name: RegExp) => bar.getByRole("link", { name }).click();

    const answer = await holdBack(page);
    await press(/^Receipts/);
    // The page is still Home, in its own colors and where it was; the frame is Receipts'.
    await expect.poll(async () => (await colors(page)).frame).toBe(RECEIPTS);
    expect((await colors(page)).page).toBe(before.page);
    expect(await top()).toBe(at);
    await expect(page.getByTestId("home")).toBeVisible();
    if (menu === "Sections") {
      await expect(page.getByTestId("top-bar-home")).toHaveAccessibleName("Receipts, staff portal home");
      await expect(bar.getByRole("link", { name: "Mileage" })).toBeVisible();
      await expect(bar.getByRole("link", { name: /^Hiring/ })).toHaveCount(0);
      // There, but not to be pressed until the page is.
      await expect(page.locator("[inert] > button[aria-label='Add a receipt or trip']")).toHaveCount(1);
    } else {
      await expect(bar.getByRole("link", { name: "Mileage" })).toBeVisible();
    }
    await expect(bar.getByRole("link", { name: /^(My receipts|Receipts)/ }).first()).not.toHaveAttribute("aria-current", "page");

    // A second press takes over: back to Home's frame in one step, with no page in between.
    await press(/^Home/);
    await expect.poll(async () => (await colors(page)).frame).toBe(before.frame);
    await expect(bar.getByRole("link", { name: "Mileage" })).toHaveCount(0);
    await answer();
    await expect(page.locator("[data-pressed]")).toHaveCount(0);
    await expect(page.getByTestId("home")).toBeVisible();

    // And arriving changes nothing more in the frame.
    const again = await holdBack(page);
    await press(/^Receipts/);
    await expect.poll(async () => (await colors(page)).frame).toBe(RECEIPTS);
    const frame = () => page.evaluate(() => [...document.querySelectorAll("[data-staff] [data-frame]:not([data-leave])")].map((el) => (el as HTMLElement).innerText.replace(/\s+/g, " ")).filter(Boolean));
    await expect(page.locator("[data-leave]")).toHaveCount(0);
    const shown = await frame();
    await page.evaluate(() => {
      const w = window as unknown as { copies: number };
      w.copies = 0;
      new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => n instanceof HTMLElement && n.matches("[data-leave][data-frame]") && w.copies++))).observe(document.querySelector("[data-staff]")!, { childList: true });
    });
    await again();
    await expect(page).toHaveURL(/\/receipts$/);
    await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true");
    expect((await colors(page)).page).toBe(RECEIPTS);
    expect(await page.evaluate(() => (window as unknown as { copies: number }).copies)).toBe(0);
    if (menu === "Sections") {
      expect((await frame()).join()).toContain(shown.at(-1)!);
      await expect(page.locator("[inert] > button[aria-label='Add a receipt or trip']")).toHaveCount(0);
    }
    await context.close();
  });
}

test("no connection and unsaved work leave the frame as it is, and no answer gives it back", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await signIn(page);
  page.setDefaultTimeout(8_000);
  await page.goto("/receipts/mileage/new", { waitUntil: "networkidle" });
  const receipts = (await colors(page)).frame;
  const bar = page.getByRole("navigation", { name: "Main" });

  await page.getByLabel("Miles, one way").fill("12");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await bar.getByRole("link", { name: "Home", exact: true }).click();
  expect((await colors(page)).frame).toBe(receipts);
  await expect(page.getByLabel("Miles, one way")).toHaveValue("12");

  // Leaving by the address bar is the browser's own question.
  page.once("dialog", (dialog) => void dialog.accept());
  await page.goto("/", { waitUntil: "networkidle" });
  const home = (await colors(page)).frame;
  await context.setOffline(true);
  await bar.getByRole("link", { name: /^Receipts/ }).click();
  await expect(page.getByTestId("offline-notice")).toBeVisible();
  expect((await colors(page)).frame).toBe(home);
  await context.setOffline(false);

  await page.clock.install();
  await holdBack(page);
  await bar.getByRole("link", { name: /^Receipts/ }).click();
  await expect.poll(async () => (await colors(page)).frame).toBe(RECEIPTS);
  await page.clock.fastForward(16_000);
  await expect.poll(async () => (await colors(page)).frame).toBe(home);
  await expect(page.getByTestId("home")).toBeVisible();
  await context.close();
});

test("a double tap stays on the page tapped, and a press called off dissolves back", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const home = (await colors(page)).frame;
  const bar = page.getByRole("navigation", { name: "Sections" });
  const spot = (await bar.getByRole("link", { name: /^Receipts/ }).boundingBox())!;
  const tap = () => page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2);

  const answer = await holdBack(page);
  await tap();
  await expect.poll(async () => (await colors(page)).frame).toBe(RECEIPTS);
  // Another tab is under the finger now.
  await tap();
  await answer();
  await expect(page).toHaveURL(/\/receipts$/);
  await expect(page.locator("[data-pressed]")).toHaveCount(0);

  await page.goto("/", { waitUntil: "networkidle" });
  await holdBack(page);
  await bar.getByRole("link", { name: /^Comms/ }).click();
  await expect.poll(async () => (await colors(page)).frame).not.toBe(home);
  await expect(page.locator("[data-leave]")).toHaveCount(0);
  const copies = () => page.evaluate(() => (window as unknown as { copies: number }).copies);
  await page.evaluate(() => {
    const w = window as unknown as { copies: number };
    w.copies = 0;
    new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => n instanceof HTMLElement && n.matches("header[data-leave]") && w.copies++))).observe(document.querySelector("[data-staff]")!, { childList: true });
  });
  await bar.getByRole("link", { name: /^Home/ }).click();
  await expect.poll(async () => (await colors(page)).frame).toBe(home);
  expect(await copies()).toBe(1);
  await context.close();
});
