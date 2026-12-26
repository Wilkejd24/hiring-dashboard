import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { defaultSetupDefinition } from "../../data/hiring/setup-definition";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.27: whatever changes the page from code asks about unsaved work first, as a link does (E02-UX-56). */

const ids = { role: uuidv7(), version: uuidv7() };
const NAME = `Ivy Leaver${Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6)}`;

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
let page: Page;
let candidate = "";
/** The questions asked, and the pages asked of the server. */
let asked: string[] = [];
let requests: string[] = [];
let answer = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await signIn(page, E2E_ADMIN_EMAIL);
  const admin = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rows[0]!.id;
  await pool.query(`INSERT INTO role (id, title, status, created_by) VALUES ($1, 'Made-up Usher', 'open', $2)`, [ids.role, admin]);
  await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, $4, $3)`, [ids.version, ids.role, admin, JSON.stringify(defaultSetupDefinition())]);
  await page.goto(`/roles/${ids.role}`);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  await page.getByTestId("add-candidate-dialog").getByLabel("Name").fill(NAME);
  await page.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  candidate = page.url();
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await page.getByPlaceholder("Write a note for the team…").fill("A made-up note");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByTestId("note")).toHaveCount(1);
  page.on("dialog", (d) => {
    asked.push(d.message());
    void (answer ? d.accept() : d.dismiss());
  });
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/search") requests.push(r.url());
  });
});

test.afterAll(async () => {
  await pool.query(`UPDATE role SET status = 'closed' WHERE id = $1`, [ids.role]).catch(() => {});
  await pool.end();
  await page.context().close();
});

test.beforeEach(() => {
  asked = [];
  requests = [];
  answer = false;
});

const box = () => page.getByRole("searchbox", { name: "Search candidates" });

async function searchAsks(question: string, kept: () => Promise<void>) {
  const from = page.url();
  await box().fill(NAME);
  await box().press("Enter");
  await expect.poll(() => asked).toEqual([question]);
  // No: nothing has changed, nothing was asked of the server, and nothing says a page is on its way.
  await page.waitForTimeout(700);
  expect(page.url()).toBe(from);
  expect(requests).toEqual([]);
  await expect(box()).toHaveValue(NAME);
  await expect(box()).toBeFocused();
  await expect(page.locator("[data-pressed],[data-testid=search-working]")).toHaveCount(0);
  await expect(page.getByTestId("page-change-status")).toHaveText("");
  await kept();
  // Yes: the results, and no more questions there.
  answer = true;
  await box().press("Enter");
  await expect(page.getByTestId("search-result-name")).toHaveText([NAME]);
  expect(asked).toEqual([question, question]);
  await box().press("Enter");
  await page.waitForLoadState("networkidle");
  expect(asked).toHaveLength(2);
}

test("a search asks before it leaves a half-written note", async () => {
  await page.goto(candidate, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Reply/ }).click();
  const reply = page.getByTestId("notes-card").getByRole("textbox");
  await reply.fill("Half a thought");
  await searchAsks("Discard your unsaved note?", async () => expect(reply).toHaveValue("Half a thought"));
});

test("a search asks before it leaves changed setup steps", async () => {
  await page.goto(`/roles/${ids.role}/setup?step=3`, { waitUntil: "networkidle" });
  const stage = page.getByLabel("Stage 1 name");
  await stage.fill("A changed stage");
  await searchAsks("Discard your stage changes?", async () => expect(stage).toHaveValue("A changed stage"));
});

test("the app's own Back asks too, and without unsaved work nothing asks", async () => {
  await page.goto(`/roles/${ids.role}`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: NAME }).first().click();
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  // Shown only where the portal was opened from its icon, which a test browser can't do.
  const back = page.getByTestId("app-back");
  const was = page.url();
  await page.getByRole("button", { name: /^Reply/ }).click();
  await page.getByTestId("notes-card").getByRole("textbox").fill("Half a thought");
  await back.dispatchEvent("click");
  await expect.poll(() => asked).toEqual(["Discard your unsaved note?"]);
  await page.waitForTimeout(500);
  expect(page.url()).toBe(was);
  answer = true;
  await back.dispatchEvent("click");
  await expect(page).toHaveURL(new RegExp(`/roles/${ids.role}$`));
  expect(asked).toHaveLength(2);
  await box().fill(NAME);
  await box().press("Enter");
  await expect(page.getByTestId("search-result-name")).toHaveText([NAME]);
  expect(asked).toHaveLength(2);
});
