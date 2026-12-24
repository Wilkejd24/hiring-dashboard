import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.26: Home without the module buttons. Every person is made up. Set SHOTS to a folder to keep the pictures. */

const ADMIN = "avery.plain.e2e@example.org";
const INTERVIEWER = "indra.plain.e2e@example.org";
const RECEIPTS = "robin.plain.e2e@example.org";
const NOTHING = "Nothing needs you right now.";
const SHOTS = process.env.SHOTS;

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

async function signedIn(browser: Browser, email: string, width: number): Promise<Page> {
  const phone = width < 760;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone, colorScheme: "light" });
  const page = await context.newPage();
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
  return page;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${SHOTS}/built-home-plain-${name}.jpg`, type: "jpeg", quality: 80, fullPage: (page.viewportSize()?.width ?? 0) >= 760, animations: "disabled" });
}

const menu = (page: Page) => page.getByRole("navigation", { name: (page.viewportSize()?.width ?? 0) < 760 ? "Sections" : "Main" });

/** Home has no module tiles; the menu opens each module named, and no other. */
async function expectPlainHome(page: Page, modules: string[]) {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await expect(page.getByTestId("home-tile")).toHaveCount(0);
  for (const name of ["Hiring", "Onboarding", "Receipts", "Communications"]) {
    await expect(menu(page).getByRole("link", { name: new RegExp(`^${name}\\b`) })).toHaveCount(modules.includes(name) ? 1 : 0);
  }
}

test("Home without the module buttons, for an admin, an interviewer and someone with only receipts", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query("DELETE FROM portal_link");
  await pool.query("DELETE FROM portal_notice");
  const person = async (email: string, name: string, role: string, levels: [string, string, string]) => {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level, receipts_level, communications_level) VALUES ($1, $2, $3, true, $4, true, $5, $6, $7) ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), name, email, role, ...levels],
    );
    return (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0]!.id;
  };
  const admin = await person(ADMIN, "Avery Lane", "admin", ["manage", "setup", "manage"]);
  await person(INTERVIEWER, "Indra Moss", "interviewer", ["view", "own", "view"]);
  const robin = await person(RECEIPTS, "Robin Hale", "staff", ["off", "own", "off"]);

  // Someone with only their own receipts and nothing in them: the one line, on a laptop and a phone.
  for (const [width, screen] of [[1280, "laptop"], [390, "phone"]] as const) {
    const page = await signedIn(browser, RECEIPTS, width);
    // Hidden once, for every device of theirs.
    if (width >= 760) await page.getByRole("button", { name: "Hide Getting started" }).click();
    await expect(page.getByTestId("getting-started")).toHaveCount(0);
    await expectPlainHome(page, ["Receipts"]);
    await expect(page.getByTestId("home").getByText(NOTHING)).toHaveCount(1);
    await expect(page.getByTestId("home-buttons")).toHaveCount(0);
    await expectNoSeriousA11yIssues(page);
    await shot(page, `nothing-${screen}`);

    // With a saved receipt the card is below, and the line stays.
    await pool.query("INSERT INTO receipt (id, owner_id, vendor, date, total_cents, draft) VALUES ($1, $2, 'Paper Lantern Supply', $3, 4210, false)", [uuidv7(), robin, churchDate(new Date())]);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("home-receipts")).toContainText("Paper Lantern Supply");
    await expect(page.getByTestId("home").getByText(NOTHING)).toHaveCount(1);
    await expectNoSeriousA11yIssues(page);
    await shot(page, `card-${screen}`);
    await pool.query("DELETE FROM receipt WHERE owner_id = $1", [robin]);
    await page.context().close();
  }

  const ivy = await signedIn(browser, INTERVIEWER, 1280);
  await ivy.getByRole("button", { name: "Hide Getting started" }).click();
  await expect(ivy.getByTestId("getting-started")).toHaveCount(0);
  await expectPlainHome(ivy, ["Hiring", "Onboarding", "Receipts", "Communications"]);
  await expect(ivy.getByTestId("home").getByText(NOTHING)).toHaveCount(1);
  await expect(ivy.getByTestId("home-late")).toHaveCount(0);

  // The admin gets things to do: a new applicant, and two late tasks of someone else's on a new hire.
  const desk = await signedIn(browser, ADMIN, 1280);
  await desk.getByRole("button", { name: "Hide Getting started" }).click();
  await expect(desk.getByTestId("getting-started")).toHaveCount(0);
  await desk.goto("/roles", { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "+ New role" }).click();
  const dialog = desk.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill("Student Ministry Lead");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(desk).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = desk.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await desk.getByRole("button", { name: "Role menu" }).click();
  await desk.getByRole("menuitem", { name: "Open role…" }).click();
  await desk.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(desk.getByTestId("role-status").first()).toHaveText("Open");
  for (const name of ["Wren Castle", "Tamsin Orr"]) {
    await desk.goto(`/roles/${roleId}`, { waitUntil: "networkidle" });
    await desk.getByRole("button", { name: "+ Add candidate" }).first().click();
    const add = desk.getByTestId("add-candidate-dialog");
    await add.getByLabel("Name").fill(name);
    await add.getByLabel("Email address").fill(`${name.split(" ")[0]!.toLowerCase()}.plain@example.com`);
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(desk.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  const hired = (await pool.query<{ id: string }>("SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = 'Tamsin Orr'")).rows[0]!.id;
  await pool.query("UPDATE application SET outcome = 'hired', outcome_reason = 'Vote', decided_at = now() WHERE id = $1", [hired]);
  const onboarding = uuidv7();
  await pool.query("INSERT INTO onboarding (id, application_id, start_date, status, created_by) VALUES ($1, $2, $3, 'active', $4)", [onboarding, hired, addDays(churchDate(new Date()), 7), admin]);
  const owner = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [INTERVIEWER])).rows[0]!.id;
  for (const [n, title] of ["Hand over the keys", "Set up email"].entries()) {
    await pool.query("INSERT INTO onboarding_task (id, onboarding_id, title, due_date, position, assignee_kind, assignee_user_id) VALUES ($1, $2, $3, '2026-01-05', $4, 'user', $5)", [uuidv7(), onboarding, title, n, owner]);
  }

  // Without an admin's button: nothing is drawn where the buttons go.
  await expectPlainHome(desk, ["Hiring", "Onboarding", "Receipts", "Communications"]);
  await expect(desk.getByTestId("home-buttons")).toHaveCount(0);
  const needs = desk.getByTestId("home-needs-you");
  await expect(needs.getByTestId("today-new")).toContainText("1 new applicant for Student Ministry Lead");
  const late = needs.getByTestId("home-late");
  await expect(late).toContainText(/\d+ onboarding tasks are late/);
  await expect(desk.getByText(NOTHING)).toHaveCount(0);
  // The number is the one beside New hires in the menu.
  const count = (await late.locator("p").first().textContent())!.match(/\d+/)![0];
  await expect(menu(desk).getByRole("link", { name: `Onboarding, ${count} waiting` })).toBeVisible();

  // With one: it is drawn above "Needs you today", in the tiles' look.
  await pool.query("INSERT INTO portal_link (id, place, name, line, url, icon, position, created_by, updated_by) VALUES ($1, 'button', 'Sunday plan', 'This week’s order', 'https://example.org/plan', 'calendar', 0, $2, $2)", [uuidv7(), admin]);
  await pool.query("INSERT INTO portal_link (id, place, name, line, url, icon, position, created_by, updated_by) VALUES ($1, 'guide', 'Staff handbook', null, 'https://example.org/handbook', 'book', 0, $2, $2)", [uuidv7(), admin]);
  await desk.goto("/", { waitUntil: "networkidle" });
  await expect(desk.getByTestId("home-buttons").getByTestId("home-button")).toHaveCount(1);
  expect((await desk.getByTestId("home-buttons").boundingBox())!.y).toBeLessThan((await needs.boundingBox())!.y);
  await expectNoSeriousA11yIssues(desk);
  await shot(desk, "admin-laptop");
  await desk.emulateMedia({ colorScheme: "dark" });
  await desk.reload({ waitUntil: "networkidle" });
  await expectNoSeriousA11yIssues(desk);
  await shot(desk, "admin-laptop-dark");

  const phone = await signedIn(browser, ADMIN, 390);
  await expect(phone.getByTestId("home-late")).toBeVisible();
  await shot(phone, "admin-phone");
  await phone.emulateMedia({ colorScheme: "dark" });
  await phone.reload({ waitUntil: "networkidle" });
  await shot(phone, "admin-phone-dark");

  // The row opens New hires.
  await phone.getByTestId("home-late").getByRole("link", { name: "Open New hires" }).click();
  await expect(phone).toHaveURL(/\/onboarding$/);
  await pool.query("DELETE FROM portal_link");
  await pool.end();
});
