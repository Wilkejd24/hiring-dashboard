import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { defaultSetupDefinition } from "../../data/hiring/setup-definition";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.12: a new page starts at its top, Back returns to where the list was, and a `#place` is still gone to. */

const SETUP = defaultSetupDefinition();
const ids = { role: uuidv7(), version: uuidv7(), request: uuidv7(), receipt: uuidv7() };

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

let pool: Pool;

test.beforeAll(async () => {
  pool = new Pool({ connectionString: E2E_DATABASE_URL });
});

test.afterAll(async () => {
  await pool.query(`DELETE FROM receipt WHERE id = $1`, [ids.receipt]);
  await pool.query(`DELETE FROM communication_request WHERE id = $1`, [ids.request]);
  await pool.query(`DELETE FROM role_setup_version WHERE id = $1`, [ids.version]);
  await pool.query(`DELETE FROM role WHERE id = $1`, [ids.role]);
  await pool.end();
});

const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** The page's title is on screen and nothing lies over it. */
const titleInSight = (page: Page) =>
  page.locator("main h1").evaluate((h1) => {
    const box = h1.getBoundingClientRect();
    const on = document.elementFromPoint(box.left + 4, box.top + box.height / 2);
    return box.top >= 0 && (on === h1 || h1.contains(on));
  });

for (const [screen, viewport] of [
  ["a laptop", { width: 1280, height: 320 }],
  ["a phone", { width: 390, height: 400 }],
] as const) {
  test(`from a list to an item and back, on ${screen}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await signIn(page, E2E_ADMIN_EMAIL);
    const admin = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rows[0]!.id;
    await pool.query(`INSERT INTO role (id, title, status, created_by) VALUES ($1, 'Scroll Organist', 'open', $2) ON CONFLICT DO NOTHING`, [ids.role, admin]);
    await pool.query(`INSERT INTO role_setup_version (id, role_id, version, definition, created_by) VALUES ($1, $2, 1, $4, $3) ON CONFLICT DO NOTHING`, [ids.version, ids.role, admin, JSON.stringify(SETUP)]);
    await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, on_date, answers) VALUES ($1, $2, 'Scroll sign', 'Everyone', current_date + 30, '{"needs":["tell"]}') ON CONFLICT DO NOTHING`, [ids.request, admin]);

    // One of their own to check, so Home has something to open.
    await pool.query(`INSERT INTO receipt (id, owner_id, state, draft, paid_by) VALUES ($1, $2, 'to_hand_in', true, 'own') ON CONFLICT DO NOTHING`, [ids.receipt, admin]);
    // A note, so the request has a section with an id, low down the page.
    await pool.query(`INSERT INTO communication_request_note (id, request_id, by_id, body) SELECT $1, $2, $3, 'Where should it hang?' WHERE NOT EXISTS (SELECT 1 FROM communication_request_note WHERE request_id = $2)`, [uuidv7(), ids.request, admin]);

    for (const [list, item] of [
      ["/", `/receipts/check/${ids.receipt}`],
      ["/roles", `/roles/${ids.role}`],
      ["/settings", "/settings/users"],
      ["/communications/requests", `/communications/requests/${ids.request}`],
    ] as const) {
      await page.goto(list, { waitUntil: "networkidle" });
      const link = page.locator(`main a[href="${item}"]`).first();
      // A little way down, as a thumb leaves it: the link stays in sight.
      await page.evaluate(() => window.scrollTo(0, 40));
      const left = await scrolled(page);
      expect(left, `${list} is scrolled`).toBeGreaterThan(20);
      await link.evaluate((a) => (a as HTMLAnchorElement).click());
      await expect(page, list).toHaveURL(new RegExp(`${item}$`));
      await expect(page.locator("main h1"), list).toBeVisible();
      await expect.poll(() => scrolled(page), `${item} starts at its top`).toBe(0);
      expect(await titleInSight(page), `${item} title`).toBe(true);

      await page.goBack();
      await expect(page, list).toHaveURL(new RegExp(`${list}$`));
      await expect.poll(() => scrolled(page), `Back to ${list}`).toBe(left);
    }

    // A link to a place on another page. No page links to one today, so the router is sent there itself.
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate((href) => (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(href), `/communications/requests/${ids.request}#notes`);
    await expect(page).toHaveURL(/#notes$/);
    await expect(page.locator("#notes")).toBeInViewport();
    expect(await scrolled(page)).toBeGreaterThan(0);
    await context.close();
  });
}
