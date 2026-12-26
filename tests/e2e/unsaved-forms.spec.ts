import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { defaultSetupDefinition } from "../../data/hiring/setup-definition";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 19.29: every module's forms ask before typed work is lost, by a link, a closed dialog, and the browser's own
 * Back and Forward; and with nothing typed Back is what it always was. Everything here is made up.
 */

const ids = { role: uuidv7(), version: uuidv7(), receipt: uuidv7() };
const TITLE = `Made-up Sexton ${Math.random().toString(36).slice(2, 7)}`;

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
let context: BrowserContext;
let page: Page;
let asked: string[] = [];
let answer = false;

/** Every question is written down and answered with `answer`. */
function listen(to: Page) {
  to.on("dialog", (d) => {
    asked.push(d.message());
    void (answer ? d.accept() : d.dismiss());
  });
}

test.describe.configure({ mode: "default" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  context = await browser.newContext({ viewport: { width: 1280, height: 480 } });
  page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  const admin = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rows[0]!.id;
  await pool.query(`INSERT INTO role (id, title, status, created_by) VALUES ($1, $2, 'open', $3)`, [ids.role, TITLE, admin]);
  await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, $4, $3)`, [ids.version, ids.role, admin, JSON.stringify(defaultSetupDefinition())]);
  await pool.query(`INSERT INTO receipt (id, owner_id, state, draft, paid_by) VALUES ($1, $2, 'to_hand_in', true, 'own')`, [ids.receipt, admin]);
  listen(page);
});

test.afterAll(async () => {
  await pool.query(`DELETE FROM receipt WHERE id = $1`, [ids.receipt]).catch(() => {});
  await pool.query(`UPDATE role SET status = 'closed' WHERE id = $1`, [ids.role]).catch(() => {});
  await pool.end();
  await context.close();
});

test.beforeEach(() => {
  asked = [];
  answer = false;
});

/** What Next.js keeps for the step, the number of steps, the address and how far down the page is. */
const place = (on: Page) => on.evaluate(() => ({ url: location.href, steps: history.length, state: JSON.stringify(history.state), top: scrollY }));
const back = (on: Page) => on.evaluate(() => history.back());
const forward = (on: Page) => on.evaluate(() => history.forward());
/** Long enough for a page change that shouldn't happen to have happened. */
const quiet = (on: Page) => on.waitForTimeout(500);

/** From one page to another as the portal's links go, so that Back is the portal's to answer. */
async function open(on: Page, from: string, to: string) {
  await on.goto(from, { waitUntil: "networkidle" });
  await go(on, to);
}
async function go(on: Page, to: string) {
  await on.evaluate((href) => (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(href), to);
  await expect(on).toHaveURL(new RegExp(`${to.replace(/[?]/g, "\\?")}$`));
  await on.waitForLoadState("networkidle");
}

/** Back: no, no again, then yes, which arrives in one press. */
async function backAsks(on: Page, from: string, question: string, kept: () => Promise<void>) {
  const before = await place(on);
  for (const times of [1, 2]) {
    await back(on);
    await expect.poll(() => asked).toEqual(Array(times).fill(question));
    await quiet(on);
    expect(await place(on)).toEqual(before);
    await kept();
    expect(asked).toHaveLength(times);
  }
  answer = true;
  await back(on);
  await expect(on).toHaveURL(new RegExp(`${from}$`));
  await quiet(on);
  expect(asked).toHaveLength(3);
  expect((await place(on)).steps).toBe(before.steps);
}

const FORMS: { name: string; from: string; to: string; question: string; before?: (p: Page) => Promise<void>; box: (p: Page) => ReturnType<Page["getByLabel"]> }[] = [
  { name: "a receipt's details", from: "/receipts", to: `/receipts/check/${ids.receipt}`, question: "Discard your changes to this receipt?", box: (p) => p.getByLabel("Where", { exact: true }) },
  { name: "a trip", from: "/receipts/mileage", to: "/receipts/mileage/new", question: "Discard this unsaved trip?", box: (p) => p.getByLabel("What was it for?") },
  { name: "a request to Communications", from: "/communications", to: "/communications/requests/new", question: "Discard this unsaved request?", box: (p) => p.getByLabel("What is it for?") },
  {
    name: "Good to know for new hires",
    from: "/settings/onboarding",
    to: "/settings/onboarding/good-to-know",
    question: "Discard your changes to Good to know?",
    before: (p) => p.getByRole("button", { name: "Add a question" }).click(),
    box: (p) => p.getByLabel("Question 1", { exact: true }),
  },
  { name: "the pinned notice", from: "/settings", to: "/settings/home", question: "Discard your unsaved notice?", box: (p) => p.getByTestId("portal-notice-settings").getByLabel("Title") },
  { name: "a role's setup", from: "/roles", to: `/roles/${ids.role}/setup?step=3`, question: "Discard your stage changes?", box: (p) => p.getByLabel("Stage 1 name") },
];

for (const form of FORMS) {
  test(`${form.name}: Back and a link ask, and undoing the typing ends it`, async () => {
    await open(page, form.from, form.to);
    await form.before?.(page);
    const box = form.box(page);
    const was = await box.inputValue();
    await box.fill("Half a thought");
    // A link asks, once.
    const at = page.url();
    await page.locator('a[href="/"]:visible').first().click();
    await expect.poll(() => asked).toEqual([form.question]);
    await quiet(page);
    expect(page.url()).toBe(at);
    asked = [];
    await backAsks(page, form.from, form.question, async () => expect(box).toHaveValue("Half a thought"));

    // Typed and undone: nothing to lose, and Back goes in one press.
    asked = [];
    answer = false;
    await go(page, form.to);
    await form.before?.(page);
    await box.fill("Half a thought");
    await box.fill(was);
    await back(page);
    await expect(page).toHaveURL(new RegExp(`${form.from}$`));
    expect(asked).toEqual([]);
  });
}

test("a dialog asks on Escape, on its close button and on Back; its Cancel closes at once", async () => {
  await open(page, "/", "/communications");
  const add = page.getByRole("button", { name: "Add", exact: true }).first();
  const dialog = page.getByTestId("add-window");
  const title = dialog.getByLabel("What is it?");
  // Opened and closed with nothing typed: not a word.
  await add.click();
  await title.press("Escape");
  await expect(dialog).toBeHidden();
  expect(asked).toEqual([]);

  await add.click();
  await title.fill("Half a thought");
  for (const times of [1, 2, 3]) {
    await title.press("Escape");
    await expect.poll(() => asked).toHaveLength(times);
    await expect(dialog).toBeVisible();
    await expect(title).toHaveValue("Half a thought");
  }
  await dialog.getByRole("button", { name: "Close" }).click();
  expect(asked).toEqual(Array(4).fill("Discard this unsaved item?"));
  await expect(title).toHaveValue("Half a thought");
  answer = true;
  await title.press("Escape");
  await expect(dialog).toBeHidden();
  expect(asked).toHaveLength(5);

  await add.click();
  await expect(title).toHaveValue("");
  await title.fill("Half a thought");
  asked = [];
  answer = false;
  await backAsks(page, "/", "Discard this unsaved item?", async () => expect(title).toHaveValue("Half a thought"));

  asked = [];
  answer = false;
  await page.goto("/roles", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "+ New role" }).click();
  const role = page.getByTestId("new-role-dialog");
  await role.getByLabel("Title").fill("Half a role");
  await role.getByLabel("Title").press("Escape");
  await expect.poll(() => asked).toEqual(["Discard this unsaved role?"]);
  await expect(role.getByLabel("Title")).toHaveValue("Half a role");
  // A dialog the browser shuts by itself is put back for its question: it doesn't come in again or leave a picture.
  const again = await role.evaluate(async (el) => {
    const own = el as HTMLDialogElement;
    await Promise.all(own.getAnimations().map((a) => a.finished));
    own.close();
    await new Promise((done) => own.addEventListener("close", () => requestAnimationFrame(done), { once: true }));
    return { open: own.open, moving: own.getAnimations().length, pictures: document.querySelectorAll("[data-leave]").length };
  });
  expect(again).toEqual({ open: true, moving: 0, pictures: 0 });
  expect(asked).toHaveLength(2);
  await role.getByRole("button", { name: "Cancel" }).click();
  await expect(role).toBeHidden();
  expect(asked).toHaveLength(2);
});

test("a form's own Cancel link closes at once", async () => {
  await open(page, "/receipts/mileage", "/receipts/mileage/new");
  await page.getByLabel("What was it for?").fill("Half a thought");
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/receipts\/mileage$/);
  expect(asked).toEqual([]);
});

test("with nothing typed, Back and Forward are as they were", async () => {
  await open(page, "/settings", "/settings/home");
  await page.getByTestId("portal-notice-settings").getByLabel("Title").focus();
  const there = await place(page);
  await back(page);
  await expect(page).toHaveURL(/\/settings$/);
  expect((await place(page)).steps).toBe(there.steps);
  await forward(page);
  await expect(page).toHaveURL(/\/settings\/home$/);
  await expect(page.getByTestId("portal-notice-settings")).toBeVisible();
  const again = await place(page);
  expect([again.steps, again.state]).toEqual([there.steps, there.state]);
  expect(asked).toEqual([]);
});

test("Forward asks, a longer step back comes back the same way, and the page stays where it was scrolled", async () => {
  await open(page, "/", "/settings");
  await go(page, "/settings/home");
  await go(page, "/roles");
  await back(page);
  await expect(page).toHaveURL(/\/settings\/home$/);
  const title = page.getByTestId("portal-notice-settings").getByLabel("Title");
  await title.fill("Half a thought");
  await page.evaluate(() => window.scrollTo(0, 60));
  await quiet(page);
  const before = await place(page);
  expect(before.top).toBeGreaterThan(0);
  const question = "Discard your unsaved notice?";
  await forward(page);
  await expect.poll(() => asked).toEqual([question]);
  await quiet(page);
  expect(await place(page)).toEqual(before);
  await page.evaluate(() => history.go(-2));
  await expect.poll(() => asked).toEqual([question, question]);
  await quiet(page);
  expect(await place(page)).toEqual(before);
  await expect(title).toHaveValue("Half a thought");
  answer = true;
  await forward(page);
  await expect(page).toHaveURL(/\/roles$/);
  expect(asked).toHaveLength(3);
  // Yes was for that press alone, and nothing is left asking.
  answer = false;
  await back(page);
  await expect(page).toHaveURL(/\/settings\/home$/);
  expect(asked).toHaveLength(3);
});

test("a finished save doesn't ask", async () => {
  await open(page, "/settings", "/settings/home");
  const card = page.getByTestId("portal-notice-settings");
  await card.getByLabel("Title").fill("A made-up notice");
  await card.getByRole("button", { name: "Save notice" }).click();
  await expect(page.getByTestId("saved-message")).toBeVisible();
  await back(page);
  await expect(page).toHaveURL(/\/settings$/);

  // A save that changes the page itself: no question on the way, nor on Back from there.
  await open(page, "/roles", `/roles/${ids.role}`);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const add = page.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Ash Sample");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: "Ash Sample", level: 1 })).toBeVisible();
  await back(page);
  await expect(page).toHaveURL(new RegExp(`/roles/${ids.role}$`));
  expect(asked).toEqual([]);
});

test("Back is held without the Navigation API, which older phones have not and WebKit counts wrongly", async ({ browser }: { browser: Browser }) => {
  const plain = await browser.newContext({ viewport: { width: 1280, height: 480 }, storageState: await context.storageState() });
  // As in browsers before it came: the portal finds no `navigation`.
  await plain.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
  const old = await plain.newPage();
  listen(old);
  await open(old, "/settings", "/settings/home");
  expect(await old.evaluate(() => (window as unknown as { navigation?: unknown }).navigation)).toBeUndefined();
  // Next.js's own words in the step are all there.
  expect(await old.evaluate(() => Object.keys(history.state))).toEqual(expect.arrayContaining(["__NA", "__PRIVATE_NEXTJS_INTERNALS_TREE"]));
  const there = await place(old);
  await back(old);
  await expect(old).toHaveURL(/\/settings$/);
  await forward(old);
  await expect(old).toHaveURL(/\/settings\/home$/);
  expect((await place(old)).steps).toBe(there.steps);
  expect(asked).toEqual([]);
  const title = old.getByTestId("portal-notice-settings").getByLabel("Title");
  await title.fill("Half a thought");
  await backAsks(old, "/settings", "Discard your unsaved notice?", async () => expect(title).toHaveValue("Half a thought"));
  await plain.close();
});
