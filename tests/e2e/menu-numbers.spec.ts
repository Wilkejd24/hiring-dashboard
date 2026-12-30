import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.8: the numbers in the menu, on a laptop and a phone. Made-up people and things. Set SHOTS to keep pictures. */

const ADMIN = "morgan.numbers.e2e@example.org";
const STAFF = "casey.numbers.e2e@example.org";
const SHOTS = process.env.SHOTS;
const SHOTS_DARK = process.env.SHOTS_DARK;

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
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 800 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone });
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

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${SHOTS}/built-menu-numbers-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

/** A role with a new applicant, a late onboarding task, two things sent back, a hand-in waiting and a request. */
async function seed(pool: Pool) {
  for (const table of ["communication_request", "receipt_settings", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
  const person = async (email: string, name: string, role: string, finance = false) => {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, finance_access, onboarding_level, receipts_level, communications_level) VALUES ($1, $2, $3, true, $4, true, $5, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END, CASE $4::app_role WHEN 'admin' THEN 'setup' ELSE 'own' END, CASE $4::app_role WHEN 'admin' THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role, finance]);
    return (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0]!.id;
  };
  const admin = await person(ADMIN, "Morgan Vale", "admin", true);
  const casey = await person(STAFF, "Casey Brook", "staff");

  /** Money handed in by `owner`: one trip each, `sentBack` of them returned with a note. */
  const handIn = async (owner: string, trips: number, sentBack: number, by: string) => {
    const handInId = uuidv7();
    await pool.query(`INSERT INTO receipt_hand_in (id, owner_id, handed_in_at, state) VALUES ($1, $2, now(), 'open')`, [handInId, owner]);
    for (let n = 0; n < trips; n++) {
      const trip = uuidv7();
      const back = n < sentBack;
      await pool.query(`INSERT INTO receipt_trip (id, owner_id, date, purpose, miles_hundredths, state) VALUES ($1, $2, '2026-12-03', 'Hospital visit', 1070, $3)`, [trip, owner, back ? "to_hand_in" : "handed_in"]);
      await pool.query(
        `INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, trip_id, rate_ten_thousandths, released_at, sent_back_at, sent_back_note, sent_back_by) VALUES ($1, $2, $3, $4, 7000, $5, $5, $6, $7)`,
        [uuidv7(), handInId, owner, trip, back ? new Date() : null, back ? "Which hospital?" : null, back ? by : null],
      );
    }
  };
  await handIn(admin, 1, 1, casey);
  await handIn(casey, 3, 1, admin);
  const receipt = uuidv7();
  const back = uuidv7();
  await pool.query(`INSERT INTO receipt (id, owner_id, vendor, date, total_cents, paid_by, state, draft) VALUES ($1, $2, 'Paper Lantern Supply', '2026-12-08', 4210, 'own', 'to_hand_in', false)`, [receipt, admin]);
  await pool.query(`INSERT INTO receipt_hand_in (id, owner_id, handed_in_at, state) VALUES ($1, $2, now(), 'open')`, [back, admin]);
  await pool.query(`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, receipt_id, released_at, sent_back_at, sent_back_note, sent_back_by) VALUES ($1, $2, $3, $4, now(), now(), 'Which event?', $5)`, [uuidv7(), back, admin, receipt, casey]);
  return { admin, casey };
}

test("the menu shows what waits, on a laptop and a phone", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const { admin } = await seed(pool);

  // Nothing waits for Casey but one trip sent back.
  const desk = await signedIn(browser, ADMIN, 1280);
  const phone = await signedIn(browser, ADMIN, 390);

  // A role with two candidates, made as a person would; one is then hired with two tasks long past due.
  await desk.goto("/roles", { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "+ New role" }).click();
  const dialog = desk.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill("Children’s Ministry Lead");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(desk).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = desk.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await desk.getByRole("button", { name: "Role menu" }).click();
  await desk.getByRole("menuitem", { name: "Open role…" }).click();
  await desk.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(desk.getByTestId("role-status").first()).toHaveText("Open");
  for (const name of ["Robin Field", "Jordan Reed"]) {
    await desk.goto(`/roles/${roleId}`, { waitUntil: "networkidle" });
    await desk.getByRole("button", { name: "+ Add candidate" }).first().click();
    const add = desk.getByTestId("add-candidate-dialog");
    await add.getByLabel("Name").fill(name);
    await add.getByLabel("Email address").fill(`${name.split(" ")[0]!.toLowerCase()}.numbers@example.com`);
    await add.getByRole("button", { name: "Add candidate" }).click();
    await expect(desk.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  const hired = (await pool.query<{ id: string }>("SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = 'Jordan Reed'")).rows[0]!.id;
  await pool.query("UPDATE application SET outcome = 'hired', outcome_reason = 'Vote', decided_at = now() WHERE id = $1", [hired]);
  const onboarding = uuidv7();
  await pool.query("INSERT INTO onboarding (id, application_id, start_date, status, created_by) VALUES ($1, $2, $3, 'active', $4)", [onboarding, hired, addDays(churchDate(new Date()), 7), admin]);
  for (const [n, title] of ["Hand over the keys", "Set up email"].entries()) {
    await pool.query("INSERT INTO onboarding_task (id, onboarding_id, title, due_date, position, assignee_kind) VALUES ($1, $2, $3, '2026-01-05', $4, 'hiring_manager')", [uuidv7(), onboarding, title, n]);
  }
  await phone.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await phone.getByLabel("What is it for?").fill("Winter Coat Swap");
  await phone.getByLabel("Who is it for?").fill("Families on our street");
  await phone.getByRole("radio", { name: "Not sure yet" }).check();
  await phone.getByRole("checkbox", { name: "Something else", exact: true }).check();
  await phone.getByLabel(/^What do you need\?/).last().fill("Help finding volunteers.");
  await phone.getByRole("button", { name: "Add request" }).click();
  await expect(phone).not.toHaveURL(/requests\/new/);

  // And an answer to another of theirs that they have not read.
  await pool.query(
    "INSERT INTO communication_request (id, requested_by, what, audience, details, answers, state, reply, handled_by) SELECT $1, requested_by, 'Spring Clean-up', audience, '', answers, 'declined', 'The building is booked that week.', requested_by FROM communication_request LIMIT 1",
    [uuidv7()],
  );

  // Home, laptop: each closed module shows its sum, read out in words.
  const main = desk.getByRole("navigation", { name: "Main" });
  // Story 19.12: Home has worked Today's number out itself, so the menu asks for the others only.
  const asked = desk.waitForRequest(/\/api\/menu-counts/);
  await desk.goto("/", { waitUntil: "networkidle" });
  expect((await asked).url()).toContain("?have=today");
  await expect(main.getByRole("link", { name: "Receipts, 3 waiting" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Onboarding, 2 waiting" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Communications, 2 waiting" })).toBeVisible();
  await expect(main.getByRole("link", { name: /^Hiring, \d+ waiting$/ })).toBeVisible();
  await expectNoSeriousA11yIssues(desk);
  await shot(desk, "home-laptop");

  // Inside a module the pages show their own, and the module's entry shows none.
  // A request waiting for an answer and an answer not read yet are both on Requests (story 22.8).
  await desk.goto("/communications/requests", { waitUntil: "networkidle" });
  await expect(main.getByRole("link", { name: "Requests, 2 waiting" })).toBeVisible();
  await expect(desk.getByRole("link", { name: "I asked for 1 new" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Communications", exact: true })).toBeVisible();
  await expectNoSeriousA11yIssues(desk);
  await shot(desk, "communications-laptop");
  await desk.goto("/receipts", { waitUntil: "networkidle" });
  await expect(main.getByRole("link", { name: "My receipts, 1 waiting" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Mileage, 1 waiting" })).toBeVisible();
  // Only Casey’s hand-in still holds something: the admin’s two went back whole.
  await expect(main.getByRole("link", { name: "Finance, 1 waiting" })).toBeVisible();
  await expectNoSeriousA11yIssues(desk);
  await shot(desk, "receipts-laptop");

  // The other fills: the number is readable on each.
  await desk.goto("/onboarding", { waitUntil: "networkidle" });
  await expect(main.getByRole("link", { name: "Starting and leaving, 2 waiting" })).toBeVisible();
  await expectNoSeriousA11yIssues(desk);
  await desk.goto("/today", { waitUntil: "networkidle" });
  await expect(main.getByRole("link", { name: /^Today, \d+ waiting$/ })).toBeVisible();
  await expectNoSeriousA11yIssues(desk);

  // Dark mode (story 19.11) follows the device; the numbers are as readable there.
  await desk.emulateMedia({ colorScheme: "dark" });
  for (const path of ["/", "/today", "/onboarding", "/receipts", "/communications/requests"]) {
    await desk.goto(path, { waitUntil: "networkidle" });
    await expect(main.getByTestId("menu-count").first()).toBeVisible();
    // Each number is its entry's two colors swapped, so it is exactly as readable as the words.
    const swapped = await main.getByTestId("menu-count").evaluateAll((badges) =>
      badges.every((badge) => {
        const link = badge.closest("a")!;
        const behind = [link, link.closest("aside")!].map((e) => getComputedStyle(e).backgroundColor).find((c) => c !== "rgba(0, 0, 0, 0)");
        return getComputedStyle(badge).backgroundColor === getComputedStyle(link).color && getComputedStyle(badge).color === behind;
      }),
    );
    expect(swapped).toBe(true);
    await expectNoSeriousA11yIssues(desk);
    if (SHOTS_DARK) await desk.screenshot({ path: `${SHOTS_DARK}/dark${path.replaceAll("/", "-")}.jpg`, type: "jpeg", quality: 70 });
  }
  await desk.emulateMedia({ colorScheme: "light" });

  // Phone: on the icons in the bottom bar.
  const bar = phone.getByRole("navigation", { name: "Sections" });
  await phone.goto("/", { waitUntil: "networkidle" });
  await expect(bar.getByRole("link", { name: "Receipts, 3 waiting" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Comms, 2 waiting" })).toBeVisible();
  await shot(phone, "home-phone");
  await phone.goto("/communications/requests", { waitUntil: "networkidle" });
  await expect(bar.getByRole("link", { name: "Requests, 2 waiting" })).toBeVisible();
  await shot(phone, "communications-phone");
  await phone.goto("/receipts", { waitUntil: "networkidle" });
  // Finance has no tab, so Receipts carries its number with My receipts'.
  await expect(bar.getByRole("link", { name: "Receipts, 2 waiting" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Mileage, 1 waiting" })).toBeVisible();
  await shot(phone, "receipts-phone");
  await phone.setViewportSize({ width: 320, height: 640 });
  await expect(bar.getByRole("link", { name: "Mileage, 1 waiting" })).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await phone.setViewportSize({ width: 390, height: 844 });

  // Seen is seen: reading the answer takes its number away.
  await phone.goto("/communications/requests", { waitUntil: "networkidle" });
  await phone.getByRole("link", { name: "I asked for 1 new" }).click();
  await expect(bar.getByRole("link", { name: "Requests, 1 waiting" })).toBeVisible();

  // Moving between pages within a minute asks nothing and keeps the numbers; after a minute it asks once.
  let reads = 0;
  desk.on("request", (r) => void (new URL(r.url()).pathname === "/api/menu-counts" && reads++));
  await desk.goto("/", { waitUntil: "networkidle" });
  await expect(main.getByTestId("menu-count").first()).toBeVisible();
  await expect.poll(() => reads).toBe(1);
  await main.getByRole("link", { name: /^Receipts/ }).click();
  await expect(desk).toHaveURL(/\/receipts$/);
  await desk.waitForLoadState("networkidle");
  await expect(main.getByRole("link", { name: "Mileage, 1 waiting" })).toBeVisible();
  expect(reads).toBe(1);
  await desk.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 61_000;
  });
  await main.getByRole("link", { name: /^Mileage/ }).click();
  await expect.poll(() => reads).toBe(2);
  
  // Arriving shifts nothing.
  await pool.query("DELETE FROM communication_request");
  await desk.goto("/", { waitUntil: "networkidle" });
  await expect(main.getByRole("link", { name: "Communications", exact: true })).toBeVisible();
  const boxes = () => main.getByRole("link").evaluateAll((links) => links.map((l) => JSON.stringify(l.getBoundingClientRect())));
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await desk.route("**/api/menu-counts**", async (route) => {
    await held;
    await route.continue();
  });
  await desk.reload();
  await expect(main.getByTestId("menu-count")).toHaveCount(0);
  const before = await boxes();
  release();
  await expect(main.getByTestId("menu-count").first()).toBeVisible();
  expect(await boxes()).toEqual(before);

  // A read that fails leaves no numbers.
  await desk.unroute("**/api/menu-counts**");
  await desk.route("**/api/menu-counts**", (route) => route.fulfill({ status: 500, body: "no" }));
  await desk.reload({ waitUntil: "networkidle" });
  await expect(main.getByTestId("menu-count")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Receipts", exact: true })).toBeVisible();

  // Nothing waiting.
  for (const table of ["receipt_hand_in_item", "receipt_hand_in", "receipt_trip", "receipt"]) await pool.query(`DELETE FROM ${table}`);
  await pool.query("DELETE FROM onboarding_task");
  await pool.query("UPDATE application SET outcome = 'declined', outcome_reason = 'Other', decided_at = now() WHERE role_id = $1 AND outcome IS NULL", [roleId]);
  await pool.query("UPDATE role SET status = 'draft' WHERE id = $1", [roleId]);
  await desk.unroute("**/api/menu-counts**");
  await desk.reload({ waitUntil: "networkidle" });
  await expect(main.getByTestId("menu-count")).toHaveCount(0);
  await shot(desk, "nothing-laptop");
  await phone.goto("/", { waitUntil: "networkidle" });
  await expect(bar.getByTestId("menu-count")).toHaveCount(0);
  await shot(phone, "nothing-phone");
  await pool.end();
});
