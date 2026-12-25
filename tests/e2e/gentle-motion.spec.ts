import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.14: pages, menus and dialogs dissolve softly, never for longer than 260ms, and nobody waits for it. */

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
  await page.getByRole("button", { name: "Email me a code" }).click();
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

/** The longest time in DESIGN.md "Motion". */
const LONGEST = 260;

type Seen = { kind: string; name: string; what: string; path: string; ms: number; from: number }[];
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen.splice(0));

/** Every animation and transition that starts is written down, with how long it lasts, delay included. */
async function open(browser: Browser, viewport: { width: number; height: number }, reducedMotion: "reduce" | "no-preference" = "no-preference") {
  const context = await browser.newContext({ viewport, reducedMotion, storageState: signedIn });
  await context.addInitScript(() => {
    const list: Seen = [];
    // Every picture of what was there: what a press in the middle of it would reach.
    const pictures: { page: boolean; reached: boolean }[] = [];
    Object.assign(window, { seen: list, pictures });
    addEventListener("DOMContentLoaded", () => {
      const root = document.querySelector("[data-staff]");
      if (root)
        new MutationObserver((records) => {
          for (const n of records.flatMap((r) => [...r.addedNodes])) {
            if (!(n instanceof HTMLElement) || !("leave" in n.dataset)) continue;
            const { left, top, width, height } = n.getBoundingClientRect();
            pictures.push({ page: n.classList.contains("bg-bg"), reached: !!document.elementFromPoint(left + width / 2, top + height / 2)?.closest("[data-leave]") });
          }
        }).observe(root, { childList: true });
    });
    const note = (e: AnimationEvent | TransitionEvent) => {
      const el = e.target as HTMLElement;
      for (const a of el.getAnimations()) {
        const t = a.effect!.getComputedTiming();
        const name = (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty;
        // Loading blocks breathe for as long as they are there; nobody waits for them.
        if (name !== "pulse") list.push({ kind: e.type, name, what: el.dataset.enter ?? el.className, path: location.pathname, ms: Number(t.endTime), from: performance.now() });
      }
    };
    // What grows out of its button (story 19.27) is started from code, which sends no event.
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      list.push({ kind: "grow", name: this.matches("[data-ground]") ? "ground" : "row", what: this.className.toString(), path: location.pathname, ms: Number(a.effect!.getComputedTiming().endTime), from: performance.now() });
      return a;
    };
    addEventListener("animationstart", note, true);
    addEventListener("transitionrun", note, true);
  });
  return { context, page: await context.newPage() };
}

/** Signed in once for all of them: links are limited per minute. */
let signedIn: Awaited<ReturnType<BrowserContext["storageState"]>>;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  signedIn = await page.context().storageState();
  await page.context().close();
});

const marks = (page: Page) => page.locator("[data-enter],[data-leave]");
const pictures = (page: Page) => page.evaluate(() => (window as unknown as { pictures: { page: boolean; reached: boolean }[] }).pictures.splice(0));

test("the old page dissolves into the new one once, a press on the way still counts, and going back keeps the place", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await open(browser, { width: 1280, height: 500 });
  const menu = page.getByRole("navigation", { name: "Main" });

  // The first page is simply there.
  await page.goto("/", { waitUntil: "networkidle" });
  expect((await seen(page)).filter((s) => s.name.startsWith("ui-"))).toEqual([]);
  expect(await pictures(page)).toEqual([]);

  await menu.getByRole("link", { name: /^Receipts/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("receipts");
  await expect(marks(page)).toHaveCount(0);
  const first = await seen(page);
  // Opacity only: nothing on the page or the menu moves.
  expect(new Set(first.filter((s) => s.name.startsWith("ui-")).map((s) => s.name))).toEqual(new Set(["ui-dissolve"]));
  expect(Math.max(...first.map((s) => s.ms))).toBeLessThanOrEqual(LONGEST);
  // One picture of the page, and one of each part of the frame. None of them is in the way of a press.
  const left = await pictures(page);
  expect(left.filter((p) => p.page)).toHaveLength(1);
  expect(left.length).toBeGreaterThan(1);
  expect(left.filter((p) => p.reached)).toEqual([]);
  expect(await page.locator("aside:not([data-leave])").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(166, 90, 49)");
  // The keyboard stays on the link that was pressed.
  await expect(menu.locator('a[href="/receipts"]').first()).toBeFocused();

  // Home's own parts stream in after it and fade in where they belong, without moving.
  await menu.getByRole("link", { name: "Home" }).click();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator("main h1")).toHaveText(/^Good /);
  await page.waitForLoadState("networkidle");
  await expect(marks(page)).toHaveCount(0);
  const home = (await seen(page)).filter((s) => s.name.startsWith("ui-"));
  expect(home.some((s) => s.name === "ui-dissolve")).toBe(true);
  expect(home.filter((s) => !["ui-dissolve", "ui-fade"].includes(s.name))).toEqual([]);

  // Two presses in a row: the second one wins, and nothing is left behind.
  await menu.getByRole("link", { name: "Settings" }).dispatchEvent("click");
  await menu.getByRole("link", { name: "Onboarding" }).dispatchEvent("click");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New hires");
  await expect(marks(page)).toHaveCount(0);

  // Back keeps the place on the page.
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.waitForTimeout(200);
  const place = await page.evaluate(() => scrollY);
  expect(place).toBeGreaterThan(100);
  await menu.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(place);
  await expect(marks(page)).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
  await context.close();
});

test("dialogs, sheets and the menu under the name leave as they came", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { context, page } = await open(browser, viewport);
    // On a phone the + of Receipts grows instead (small-interactions.spec.ts); this sheet comes up as every other.
    await page.goto(viewport.width < 760 ? "/communications" : "/receipts", { waitUntil: "networkidle" });
    await seen(page);
    const add = page.locator("main").getByRole("button", { name: viewport.width < 760 ? "Add" : "Add a receipt", exact: viewport.width < 760 }).first();
    await add.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    // At once for anyone who can't see it; the picture of it is gone soon after.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(marks(page)).toHaveCount(0);
    const dialog = await seen(page);
    expect(dialog.map((s) => s.name)).toEqual(expect.arrayContaining([viewport.width < 760 ? "ui-near" : "ui-dialog", "ui-leave"]));

    await page.getByTestId("header-menu-button").click();
    await expect(page.locator("#header-menu-panel")).toBeVisible();
    await expect(page.locator("#header-menu-panel")).toHaveCSS("opacity", "1");
    const grown = await seen(page);
    expect(grown.some((s) => s.name === "ground")).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator("#header-menu-panel")).toBeHidden();
    const panel = await seen(page);
    expect(panel.some((s) => s.name === "ground")).toBe(true);
    expect(Math.max(...[...dialog, ...grown, ...panel].map((s) => s.ms))).toBeLessThanOrEqual(LONGEST);
    await context.close();
  }
});

/** Waits until half a second passes without another file asked for. (The network never settles for some of these made-up ones.) */
async function noMore(page: Page, asked: string[]) {
  for (let before = -1; before !== asked.length; ) {
    before = asked.length;
    await page.waitForTimeout(500);
  }
}

test("the picture of a dialog that leaves asks for no file again", async ({ browser }) => {
  const { context, page } = await open(browser, { width: 1280, height: 800 });
  const asked: string[] = [];
  await context.route("**/made-up-file/**", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: "text/html", headers: { "cache-control": "private, no-store" }, body: "A made-up file" });
  });
  await page.goto("/receipts", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Add a receipt" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("h2 + div").evaluate((at) => {
    const files = ["iframe:src", "img:src", "embed:src", "object:data", "video:src"].map((f) => {
      const [tag, from] = f.split(":") as [string, string];
      const el = document.createElement(tag);
      el.setAttribute(from, `/made-up-file/${tag}`);
      Object.assign(el.style, { width: "40px", height: "30px" });
      return el;
    });
    at.append(...files);
    // Every copy that joins the page is looked at then, with the size of the first box in it.
    new MutationObserver((records) => {
      for (const n of records.flatMap((r) => [...r.addedNodes])) if (n instanceof HTMLElement && "leave" in n.dataset && n.textContent) Object.assign(window, { copy: { files: n.querySelectorAll("iframe,img,embed,object,video").length, box: n.querySelector<HTMLElement>('span[style*="40px"]')?.style.height } });
    }).observe(document.querySelector("[data-staff]")!, { childList: true });
  });
  await expect.poll(() => new Set(asked).size).toBe(5);
  await noMore(page, asked);
  asked.length = 0;
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { copy: unknown }).copy)).toEqual({ files: 0, box: "30px" });
  expect(asked).toEqual([]);
  await context.close();
});

test("the picture of a page that leaves asks for no file again", async ({ browser }) => {
  const { context, page } = await open(browser, { width: 1280, height: 800 });
  const asked: string[] = [];
  await context.route("**/made-up-file/**", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: "text/html", headers: { "cache-control": "private, no-store" }, body: "A made-up file" });
  });
  await page.goto("/receipts", { waitUntil: "networkidle" });
  await page.locator("main > *").first().evaluate((at) => {
    for (const f of ["iframe:src", "img:src", "embed:src", "object:data", "video:src"]) {
      const [tag, from] = f.split(":") as [string, string];
      const el = document.createElement(tag);
      el.setAttribute(from, `/made-up-file/${tag}`);
      at.append(el);
    }
  });
  await expect.poll(() => new Set(asked).size).toBe(5);
  await noMore(page, asked);
  asked.length = 0;
  await pictures(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(marks(page)).toHaveCount(0);
  expect((await pictures(page)).filter((p) => p.page).length).toBeGreaterThan(0);
  expect(asked).toEqual([]);
  await context.close();
});

test("nothing moves for someone who asked for less motion, and public pages are as they were", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await open(browser, { width: 1280, height: 800 }, "reduce");
  await page.goto("/", { waitUntil: "networkidle" });
  await seen(page);
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: /^Receipts/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("receipts");
  await page.getByRole("button", { name: "Add a receipt" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await page.getByTestId("header-menu-button").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#header-menu-panel")).toBeHidden();
  expect(await seen(page)).toEqual([]);
  await page.goto("/jobs");
  await expect(page.locator("[data-staff]")).toHaveCount(0);
  await context.close();
});
