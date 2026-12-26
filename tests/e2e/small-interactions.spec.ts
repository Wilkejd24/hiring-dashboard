import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { defaultSetupDefinition } from "../../data/hiring/setup-definition";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Stories 19.27 and 19.30: a sheet comes from its button and goes back to it, search changes the page in place, and only opacity and transform move. */

/** Their own surnames each time: candidates of an earlier run stay. */
const letters = Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6);
const MANY = `Quill${letters}`;
const ONE = `Marrow${letters}`;
const ids = { role: uuidv7(), version: uuidv7() };
const PHONE = { width: 390, height: 780 };
const LAPTOP = { width: 1280, height: 420 };
/** The longest time in DESIGN.md "Motion". */
const LONGEST = 260;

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

let pool: Pool;
/** Signed in once for all of them: links are limited per minute. */
let signedIn: Awaited<ReturnType<BrowserContext["storageState"]>>;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const page = await browser.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  signedIn = await page.context().storageState();
  const admin = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rows[0]!.id;
  await pool.query(`INSERT INTO role (id, title, status, created_by) VALUES ($1, 'Made-up Organist', 'open', $2)`, [ids.role, admin]);
  await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, $4, $3)`, [ids.version, ids.role, admin, JSON.stringify(defaultSetupDefinition())]);
  for (const name of [...["Ada", "Ben", "Cy", "Dee", "Eve"].map((first) => `${first} ${MANY}`), `Fay ${ONE}`]) {
    await page.goto(`/roles/${ids.role}`);
    await page.getByRole("button", { name: "+ Add candidate" }).click();
    const dialog = page.getByTestId("add-candidate-dialog");
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Add candidate" }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  await page.context().close();
});

test.afterAll(async () => {
  // The candidates stay, as in the other specs; closed, the role is in nobody's way.
  await pool.query(`UPDATE role SET status = 'closed' WHERE id = $1`, [ids.role]).catch(() => {});
  await pool.end();
});

/** Everything that moves: how long it takes, delay included, and what it changes. */
type Moved = { ms: number; changes: string[]; what: string };
async function open(browser: Browser, viewport: { width: number; height: number }, more: { colorScheme?: "light" | "dark"; reducedMotion?: "reduce" } = {}) {
  const context = await browser.newContext({ viewport, storageState: signedIn, ...more });
  await context.addInitScript(() => {
    const moved: Moved[] = [];
    Object.assign(window, { moved });
    const NOT = ["offset", "computedOffset", "easing", "composite"];
    const note = (e: AnimationEvent | TransitionEvent) => {
      const el = e.target as HTMLElement;
      // A color that changes under the pointer or at a press is not motion.
      for (const a of el.getAnimations().filter((a) => !/color|^pulse$|^ui-turn$/.test((a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName)))
        moved.push({ ms: Number(a.effect!.getComputedTiming().endTime), changes: (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k).filter((n) => !NOT.includes(n))), what: el.tagName + " " + el.className });
    };
    addEventListener("animationstart", note, true);
    addEventListener("transitionrun", note, true);
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { moved: Moved[] }).moved.splice(0));
/** Story 19.30: a phone moves these without laying out or drawing the page again. `display` only waits for the rest. */
function expectLight(moved: Moved[]) {
  expect(moved.length).toBeGreaterThan(0);
  expect(new Set(moved.flatMap((m) => m.changes).filter((c) => !["opacity", "transform", "display"].includes(c)))).toEqual(new Set());
  expect(Math.max(...moved.map((m) => m.ms))).toBeLessThanOrEqual(LONGEST);
}
const leftovers = (page: Page) => page.locator("[data-hold],[data-leave],[data-enter]");
const plus = (page: Page) => page.getByRole("button", { name: "Add a receipt or trip" });
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
const box = (page: Page) => page.getByRole("searchbox", { name: "Search candidates" });
const results = (page: Page) => page.getByTestId("search-result-name");
const searches = async () => Number((await pool.query(`SELECT count(*) AS n FROM audit_event WHERE action = 'candidate.searched'`)).rows[0].n);

for (const colorScheme of ["light", "dark"] as const) {
  test(`the sheet comes up from the + and goes back to it, in ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const { context, page, errors } = await open(browser, PHONE, { colorScheme });
    await page.goto("/receipts", { waitUntil: "networkidle" });
    await drawn(page);

    // Everything in it can be pressed in the first frame, before it moves: that frame is the slow one.
    const reached = await page.evaluate(async () => {
      const button = document.querySelector<HTMLElement>('[data-guide="quick-add"]')!;
      button.focus();
      button.click();
      await new Promise(requestAnimationFrame);
      const sheet = document.querySelector("dialog[open]")!;
      if (sheet.getAnimations().some((a) => a.playState !== "paused")) return [false];
      return [...document.querySelectorAll("dialog[open] a, dialog[open] button")].map((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      });
    });
    expect(reached.length).toBeGreaterThanOrEqual(4);
    expect(new Set(reached)).toEqual(new Set([true]));
    await expect(leftovers(page)).toHaveCount(0);
    await expect.poll(() => page.getByRole("dialog").evaluate((el) => el.getAnimations().length)).toBe(0);
    expectLight(await drawn(page));
    const sheet = page.getByRole("dialog");
    const { y } = (await sheet.boundingBox())!;
    await expectNoSeriousA11yIssues(page);
    // It does not come in a second time.
    expect((await sheet.boundingBox())!.y).toBe(y);
    expect(await sheet.evaluate((el) => el.getAnimations().length)).toBe(0);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(plus(page)).toBeFocused();
    await expect(leftovers(page)).toHaveCount(0);
    expectLight(await drawn(page));

    // Quickly after each other, nothing is left behind.
    for (let i = 0; i < 3; i++) {
      await plus(page).dispatchEvent("click");
      await page.keyboard.press("Escape");
    }
    await plus(page).dispatchEvent("click");
    await expect(sheet).toBeVisible();
    await expect(leftovers(page)).toHaveCount(0);
    await sheet.getByRole("link", { name: /Log a trip/ }).click();
    await expect(page).toHaveURL(/\/receipts\/mileage\/new$/);
    await expect(leftovers(page)).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  test(`the menu comes out of the name, in ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(90_000);
    for (const viewport of [PHONE, { width: 1280, height: 800 }]) {
      const { context, page, errors } = await open(browser, viewport, { colorScheme });
      await page.goto("/receipts", { waitUntil: "networkidle" });
      await drawn(page);
      const name = page.getByTestId("header-menu-button");
      const panel = page.locator("#header-menu-panel");
      await name.click();
      await expect(panel).toBeVisible();
      await expect(leftovers(page)).toHaveCount(0);
      await expect(panel).toHaveCSS("opacity", "1");
      expectLight(await drawn(page));
      await expectNoSeriousA11yIssues(page);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(name).toBeFocused();
      await expect(leftovers(page)).toHaveCount(0);
      for (let i = 0; i < 5; i++) await name.dispatchEvent("click");
      await expect(panel).toBeVisible();
      await expect(leftovers(page)).toHaveCount(0);
      await panel.getByRole("link", { name: "Getting started" }).click();
      await expect(page).toHaveURL(/\/getting-started$/);
      await expect(panel).toBeHidden();
      expect(errors).toEqual([]);
      await context.close();
    }
  });
}

for (const [screen, viewport] of [["a phone", PHONE], ["a laptop", LAPTOP]] as const) {
  test(`search changes the page in place, on ${screen}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = viewport === PHONE;
    const { context, page, errors } = await open(browser, phone ? { width: 390, height: 420 } : viewport);
    await page.goto("/roles", { waitUntil: "networkidle" });
    await page.evaluate(() => Object.assign(window, { same: true }));
    await drawn(page);

    // Typed at once, before the field is all there.
    const at = () => page.locator("main h1").evaluate((el) => el.getBoundingClientRect().top);
    const top = await at();
    if (phone) await page.getByTestId("header-search-button").click();
    else await box(page).focus();
    await page.keyboard.type(MANY);
    await expect(box(page)).toHaveValue(MANY);
    // It lies over the page, which does not move.
    expect(await at()).toBe(top);
    if (phone) expectLight(await drawn(page));
    await page.evaluate(() => scrollTo(0, 60));

    // A slow answer says so where it was asked, and to a screen reader.
    let slow = true;
    await context.route(/\/search\?/, async (route) => {
      if (slow) await new Promise((done) => setTimeout(done, 1200));
      await route.continue();
    });
    let before = await searches();
    await page.keyboard.press("Enter");
    if (phone) await expect(page.getByRole("navigation", { name: "Sections" }).locator('a[href="/search"][data-pressed]')).toBeVisible();
    await expect(page.getByTestId("search-working")).toBeVisible();
    await expect(page.getByTestId("page-change-status")).toHaveText("Loading the page");
    await expect(page.locator("main h1")).toHaveText(`“${MANY}”`);
    slow = false;
    await expect(page.getByTestId("search-working")).toHaveCount(0);
    await expect(page.getByTestId("page-change-status")).toHaveText("");
    await expect(results(page)).toHaveCount(5);
    await expect(leftovers(page)).toHaveCount(0);
    expectLight(await drawn(page));
    // The words stay, the title is whole and the page starts at its top; the portal itself was not loaded again.
    await expect(box(page)).toHaveValue(MANY);
    await expect(page).toHaveTitle(/\S/);
    const title = await page.title();
    expect(await scrolled(page)).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
    // One search is one line in the log.
    expect(await searches()).toBe(before + 1);

    // Other words, from the results: at the top again, and one more line.
    await page.evaluate(() => scrollTo(0, 150));
    await expect.poll(() => scrolled(page)).toBeGreaterThan(60);
    const place = await scrolled(page);
    before = await searches();
    await box(page).fill(ONE);
    await box(page).press("Enter");
    await expect(page.locator("main h1")).toHaveText(`“${ONE}”`);
    await expect(results(page)).toHaveText([`Fay ${ONE}`]);
    await expect.poll(() => scrolled(page)).toBe(0);
    await page.waitForLoadState("networkidle");
    expect(await searches()).toBe(before + 1);

    // Back: the first results, their words, and the place they were left at.
    await page.goBack();
    await expect(page.locator("main h1")).toHaveText(`“${MANY}”`);
    await expect(box(page)).toHaveValue(MANY);
    await expect.poll(() => scrolled(page)).toBe(place);

    // A result opens, and elsewhere the field is empty again.
    await results(page).last().click();
    await expect(page).toHaveURL(/\/applications\//);
    await expect(box(page)).toHaveValue("");
    await page.goBack();
    await expect(results(page)).toHaveCount(5);
    await expect(box(page)).toHaveValue(MANY);

    // The address itself gives the same page, and it is simply there.
    await page.goto(`/search?q=${MANY}`, { waitUntil: "networkidle" });
    await expect(results(page)).toHaveCount(5);
    expect(await page.title()).toBe(title);
    expect(await drawn(page)).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test("with less motion everything is there at once", async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page, errors } = await open(browser, PHONE, { reducedMotion: "reduce" });
  await page.goto("/receipts", { waitUntil: "networkidle" });
  await plus(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(plus(page)).toBeFocused();
  await page.getByTestId("header-menu-button").click();
  await expect(page.locator("#header-menu-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("header-search-button").click();
  await page.keyboard.type(ONE);
  await page.keyboard.press("Enter");
  await expect(results(page)).toHaveText([`Fay ${ONE}`]);
  expect(await drawn(page)).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test("the phone's bottom bar is see-through, and solid for someone who asked for that (story 19.28)", async ({ browser }) => {
  for (const [colorScheme, solid] of [["light", "0.75"], ["dark", "0.8"]] as const) {
    const { context, page } = await open(browser, PHONE, { colorScheme });
    await page.goto("/receipts", { waitUntil: "networkidle" });
    const bar = page.getByRole("navigation", { name: "Sections" });
    const look = () => bar.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backdropFilter]);
    const [ground, blur] = await look();
    expect(ground).toContain(`/ ${solid})`);
    expect(blur).toContain("blur(30px)");
    const cdp = await context.newCDPSession(page);
    for (const feature of [{ name: "prefers-reduced-transparency", value: "reduce" }, { name: "prefers-contrast", value: "more" }]) {
      await cdp.send("Emulation.setEmulatedMedia", { features: [feature, { name: "prefers-color-scheme", value: colorScheme }] });
      await expect.poll(async () => (await look())[1]).toBe("none");
      expect((await look())[0]).toMatch(/^rgb\(/);
    }
    await context.close();
  }
});
