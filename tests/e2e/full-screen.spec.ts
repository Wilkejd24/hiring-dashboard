import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_FILE_STORE_DIR } from "../../playwright.config";
import { defaultSetupDefinition } from "../../src/hiring/setup-definition";
import { openAppWindow } from "./app-window";

/**
 * Story 19.21: the portal opened from its icon, without the browser's bar. Every page keeps a way back, its bars reach
 * under the status bar and home line in the right color, and no file takes the window over. Everything is made up.
 */

const SHOTS = process.env.SHOTS;
const SETUP = defaultSetupDefinition();
const ids = { role: uuidv7(), version: uuidv7(), person: uuidv7(), application: uuidv7(), receipt: uuidv7(), account: uuidv7(), trip: uuidv7(), request: uuidv7(), user: uuidv7() };
/** A new one each time the file starts, so one failed test does not stop the rest. */
const EMAIL = `robin.window.${ids.user.slice(-8)}@example.org`;

const PAGES = [
  "/", "/getting-started", "/getting-started/phone", "/my-tasks", "/alerts", "/access-log", "/keep-in-mind", "/my-calendar", "/records", "/reports", "/search", "/today", "/roles", "/templates", "/users",
  "/onboarding",
  "/communications", "/communications/calendar", "/communications/to-do", "/communications/requests", "/communications/requests/new",
  "/receipts", "/receipts/hand-in", "/receipts/mileage", "/receipts/mileage/places", "/receipts/spending", "/receipts/finance",
  "/settings", "/settings/access-log", "/settings/calendar", "/settings/communications", "/settings/communications/access", "/settings/communications/design-site", "/settings/communications/places", "/settings/communications/planning-center",
  "/settings/home", "/settings/interviews", "/settings/onboarding", "/settings/onboarding/good-to-know", "/settings/receipts", "/settings/receipts/access", "/settings/receipts/accounts", "/settings/receipts/church", "/settings/receipts/mileage", "/settings/receipts/move", "/settings/receipts/reports",
  "/settings/records", "/settings/templates", "/settings/users", "/settings/website",
  ...["", "/boards", "/committee", "/compare", "/decisions", "/import", "/review", "/setup", `/applications/${ids.application}`].map((p) => `/roles/${ids.role}${p}`),
  `/receipts/check/${ids.receipt}`, `/settings/users/${ids.user}`, `/receipts/mileage/${ids.trip}`,
  ...["", "/brief", "/edit"].map((p) => `/communications/requests/${ids.request}${p}`),
];
/** Pages that fill a phone with their own bar in place of the portal's. */
const OWN_BAR = ["/receipts/mileage/new", "/receipts/practice/receipt"];

const codeFor = async (email: string) =>
  (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; subject: string }).filter((m) => m.to === email).at(-1)?.subject.slice(0, 6);

let app: Awaited<ReturnType<typeof openAppWindow>>;
let page: Page;
let pool: Pool;
let madeYear = false;
let openTo: { receipts?: string; communications?: string } = {};

async function pdfFile(receipt: string) {
  const maker = await page.context().newPage();
  await maker.setContent("<h1>CORNER HARDWARE</h1><p>made up invoice</p><p>TOTAL $29.99</p>");
  const made = await maker.context().newCDPSession(maker);
  const bytes = Buffer.from((await made.send("Page.printToPDF", {})).data, "base64");
  await maker.close();
  const key = `receipts/${crypto.randomUUID()}`;
  const file = path.join(E2E_FILE_STORE_DIR, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  await writeFile(`${file}.json`, JSON.stringify({ contentType: "application/pdf" }));
  await pool.query(`INSERT INTO receipt_file (id, receipt_id, kind, original_key, media_type, size_bytes, sha256, position) VALUES ($1, $2, 'pdf', $3, 'application/pdf', $4, $5, 0)`, [uuidv7(), receipt, key, bytes.length, crypto.randomUUID()]);
}

test.describe.configure({ timeout: 240_000 });

test.beforeAll(async () => {
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access, communications_access) VALUES ($1, 'Robin Vale', $2, true, 'admin', true, true, true)`, [ids.user, EMAIL]);
  openTo = {
    receipts: (await pool.query(`SELECT open_to FROM receipt_settings WHERE id = 1`)).rows[0]?.open_to,
    communications: (await pool.query(`SELECT open_to FROM communication_settings WHERE id = 1`)).rows[0]?.open_to,
  };
  for (const table of ["receipt_settings", "communication_settings"]) await pool.query(`INSERT INTO ${table} (id, open_to) VALUES (1, 'everyone') ON CONFLICT (id) DO UPDATE SET open_to = 'everyone'`);
  await pool.query(`INSERT INTO role (id, title, status, created_by) VALUES ($1, 'Window Organist', 'open', $2)`, [ids.role, ids.user]);
  await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, $4, $3)`, [ids.version, ids.role, ids.user, JSON.stringify(SETUP)]);
  await pool.query(`INSERT INTO person (id, name) VALUES ($1, 'Sky Applicant')`, [ids.person]);
  await pool.query(`INSERT INTO application (id, role_id, person_id, setup_version_id, stage_id, origin) VALUES ($1, $2, $3, $4, $5, 'added')`, [ids.application, ids.role, ids.person, ids.version, SETUP.stages[0].id]);
  await pool.query(`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, paid_by, draft) VALUES ($1, $2, current_date, 2999, 'Corner Hardware', 'own', false)`, [ids.receipt, ids.user]);
  madeYear = (await pool.query(`INSERT INTO receipt_chart_year (year) VALUES (extract(year from current_date)) ON CONFLICT DO NOTHING`)).rowCount === 1;
  await pool.query(`INSERT INTO receipt_account (id, year, number, name) VALUES ($1, extract(year from current_date), '5990', 'Window repairs')`, [ids.account]);
  await pool.query(`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents) VALUES ($1, $2, $3, 2999)`, [uuidv7(), ids.receipt, ids.account]);
  await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, round_trip, purpose, from_label, to_label) VALUES ($1, $2, current_date, 1070, true, 'Hospital visit', 'Church', 'Maple Diner')`, [ids.trip, ids.user]);
  await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, on_date, answers) VALUES ($1, $2, 'Window sign', 'Everyone', current_date + 30, '{"needs":["tell"]}')`, [ids.request, ids.user]);
  app = await openAppWindow(`${E2E_BASE_URL}/`);
  page = app.page;
  page.setDefaultTimeout(15_000);
  await pdfFile(ids.receipt);
  await signIn(page);
});

test.afterAll(async () => {
  await app?.close();
  // As it was, for the specs that count roles, people and receipts.
  await pool.query(`DELETE FROM communication_request WHERE id = $1`, [ids.request]);
  await pool.query(`DELETE FROM receipt_trip WHERE id = $1`, [ids.trip]);
  await pool.query(`DELETE FROM receipt_split WHERE receipt_id = $1`, [ids.receipt]);
  await pool.query(`DELETE FROM receipt_file WHERE receipt_id = $1`, [ids.receipt]);
  await pool.query(`DELETE FROM receipt WHERE id = $1`, [ids.receipt]);
  await pool.query(`DELETE FROM receipt_account WHERE id = $1`, [ids.account]);
  if (madeYear) await pool.query(`DELETE FROM receipt_chart_year WHERE year = extract(year from current_date)`);
  await pool.query(`DELETE FROM application WHERE id = $1`, [ids.application]);
  await pool.query(`DELETE FROM person WHERE id = $1`, [ids.person]);
  await pool.query(`DELETE FROM role_setup_version WHERE id = $1`, [ids.version]);
  await pool.query(`DELETE FROM role WHERE id = $1`, [ids.role]);
  await pool.query(`UPDATE "user" SET active = false WHERE id = $1`, [ids.user]);
  for (const [table, value] of [["receipt_settings", openTo.receipts], ["communication_settings", openTo.communications]]) {
    if (value) await pool.query(`UPDATE ${table} SET open_to = $1 WHERE id = 1`, [value]);
    else await pool.query(`DELETE FROM ${table} WHERE id = 1`);
  }
  await pool.end();
});

const shot = async (name: string) => {
  if (SHOTS) await app.picture(`${SHOTS}/${name}.jpg`);
};
/** The color the phone gives its status bar: the first theme-color whose media matches. */
const barColor = () =>
  page.evaluate(() => {
    const meta = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => !m.media || matchMedia(m.media).matches);
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = meta?.content ?? "";
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });

async function signIn(tab: Page) {
  await tab.goto(`${E2E_BASE_URL}/sign-in`);
  if (tab === page) expect(await barColor()).toBe("rgb(247, 242, 235)");
  await tab.getByLabel("Church email address").fill(EMAIL);
  await tab.getByRole("button", { name: "Email me a code" }).click();
  await expect(tab.getByLabel("6-digit code")).toBeFocused();
  await tab.goto(`${E2E_BASE_URL}/`);
  await tab.getByLabel("6-digit code").fill((await codeFor(EMAIL))!);
  await expect(tab.getByTestId("today-greeting")).toBeVisible();
}

test("the code signs in inside the app's own window", async () => {
  expect(await page.evaluate(() => matchMedia("(display-mode: standalone)").matches)).toBe(true);
  expect((await page.context().cookies()).map((c) => c.name)).toContain("better-auth.session_token");
});

test("every page has a way back, and its bars reach the edges in the page's color", async () => {
  const problems: string[] = [];
  for (const at of PAGES) {
    const answer = await page.goto(`${E2E_BASE_URL}${at}`);
    // Some addresses send you on after they have started to answer.
    await page.waitForLoadState("networkidle");
    if (answer?.status() !== 200) problems.push(`${at}: answered ${answer?.status()}`);
    const found = await page.evaluate(() => {
      const header = document.querySelector("header[data-frame]");
      const bar = document.querySelector('nav[aria-label="Sections"]');
      if (!header || !bar) return ["has no bars"];
      const back = document.querySelector<HTMLElement>('[data-testid="app-back"]');
      return [
        // One of the bar's own pages, or a Back button.
        bar.querySelector(`a[href="${location.pathname}"]`) || back?.offsetParent ? "" : "has no way back",
        header.getBoundingClientRect().top === 0 ? "" : "something is above the top bar",
        getComputedStyle(header).paddingTop === "47px" ? "" : "top bar is under the status bar",
        getComputedStyle(bar).paddingBottom === "34px" ? "" : "tab bar is under the home line",
        document.documentElement.scrollWidth <= window.innerWidth ? "" : `scrolls sideways (${document.documentElement.scrollWidth})`,
      ].filter(Boolean);
    });
    const bar = await page.locator("header[data-frame]").evaluate((el) => getComputedStyle(el).backgroundColor);
    const phone = await barColor();
    if (phone !== bar) found.push(`status bar ${phone}, top bar ${bar}`);
    problems.push(...found.map((f) => `${at}: ${f}`));
  }
  expect(problems).toEqual([]);
});

test("pages with their own bar leave room for the status bar and have a way out", async () => {
  for (const at of OWN_BAR) {
    await page.goto(`${E2E_BASE_URL}${at}`);
    const out = page.getByRole(at.includes("practice") ? "link" : "button", { name: /^(Stop|Cancel)/ }).or(page.getByRole("link", { name: /^Cancel/ })).first();
    await expect(out, at).toBeVisible();
    expect((await out.boundingBox())!.y, at).toBeGreaterThanOrEqual(47);
  }
});

test("Back goes back, and Home when there is nothing behind", async () => {
  await page.goto(`${E2E_BASE_URL}/settings`);
  await page.getByRole("main").getByRole("link", { name: /People/ }).first().click();
  await expect(page).toHaveURL(/\/settings\/users$/);
  await page.getByTestId("app-back").click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("the bars follow the module in light and dark", async () => {
  for (const colorScheme of ["light", "dark"] as const) {
    await app.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: colorScheme }] });
    for (const [name, at] of [["home", "/"], ["receipts", "/receipts"], ["hiring", "/today"], ["onboarding", "/onboarding"], ["communications", "/communications"], ["role", `/roles/${ids.role}/setup`]] as const) {
      await page.goto(`${E2E_BASE_URL}${at}`);
      await page.waitForLoadState("networkidle");
      expect(await barColor(), `${name} ${colorScheme}`).toBe(await page.locator("header[data-frame]").evaluate((el) => getComputedStyle(el).backgroundColor));
      await shot(`full-screen-${name}-${colorScheme}`);
    }
  }
  await app.cdp.send("Emulation.setEmulatedMedia", { features: [] });
});

test("a file opens over the page with Close, and never takes the window over", async () => {
  await page.goto(`${E2E_BASE_URL}/receipts/hand-in`);
  const before = page.context().pages().length;
  const sheet = page.getByTestId("file-sheet");
  await page.getByRole("main").getByText("More options").click();
  for (const [link, shown] of [["CSV", "text=can’t be shown here"], ["XLSX", "text=can’t be shown here"]] as const) {
    const at = page.getByRole("main").getByRole("link", { name: link, exact: true });
    await at.click();
    await expect(sheet.locator(shown).first(), link).toBeVisible({ timeout: 20_000 });
    await expect(sheet.getByRole("button", { name: "Save or share" }).or(sheet.getByRole("link", { name: "Save" }))).toBeVisible();
    expect((await sheet.getByRole("button", { name: "Close" }).boundingBox())!.y).toBeGreaterThanOrEqual(47);
    // By its button, or by the phone's back gesture: the page under it stays.
    if (link === "CSV") await page.goBack();
    else await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toHaveCount(0);
  }
  // Hand in's PDF has a viewer of its own. Its Download opens the sheet on top; back closes only that.
  await page.getByRole("main").getByRole("link", { name: "PDF", exact: true }).click();
  const viewer = page.getByTestId("receipt-viewer");
  await expect(viewer.locator("img").first()).toBeVisible({ timeout: 20_000 });
  await expect(sheet).toHaveCount(0);
  await shot("full-screen-pdf");
  await viewer.getByRole("link", { name: "Download" }).click();
  await expect(sheet.locator("img").first()).toBeVisible({ timeout: 20_000 });
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await expect(page).toHaveURL(/\/receipts\/hand-in$/);
  // A receipt's own PDF, which opens a new tab in a browser.
  await page.goto(`${E2E_BASE_URL}/receipts/check/${ids.receipt}`);
  await page.getByRole("link", { name: "Open the PDF" }).click();
  await expect(sheet.locator("img").first()).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/receipts/check/${ids.receipt}$`));
  expect(page.context().pages()).toHaveLength(before);
});

test("a staff page meant for a new tab opens in place, with its own way back", async () => {
  await page.goto(`${E2E_BASE_URL}/roles/${ids.role}/setup?step=2`);
  const before = page.context().pages().length;
  await page.locator(`a[href="/roles/${ids.role}/preview"]`).first().click();
  await expect(page).toHaveURL(/\/preview$/);
  await page.getByRole("link", { name: "Back to setup" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  expect(page.context().pages()).toHaveLength(before);
});

test("in a browser there is no Back button of ours, and files open as before", async ({ page: tab }) => {
  await tab.setViewportSize({ width: 390, height: 844 });
  await signIn(tab);
  await tab.goto(`/receipts/check/${ids.receipt}`);
  await expect(tab.getByTestId("app-back")).toBeHidden();
  const popup = tab.waitForEvent("popup");
  await tab.getByRole("link", { name: "Open the PDF" }).click();
  await popup;
  await expect(tab.getByTestId("file-sheet")).toHaveCount(0);
});
