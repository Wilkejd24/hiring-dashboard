import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const REFUSED = "That sign-in link has expired or was already used.";
const BANNER = "Test data only.";

/** Every page in the (staff) group. Add new staff pages here. */
const STAFF_PAGES = ["/", "/settings/users", "/settings/access-log"];

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured)
      .filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function requestLink(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
}

async function latestLinkFor(email: string, before: number): Promise<string> {
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const messages = await emailsTo(email);
  const match = messages.at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/);
  return match![0];
}

// Rate-limited link opens wait and retry (openLink), so allow more than the default time.
test.describe.configure({ timeout: 120_000 });

/**
 * Opens a sign-in link. Better Auth rate-limits link opens from one client;
 * a limited open (429) never reaches the link, so wait and retry.
 */
async function openLink(page: Page, link: string) {
  for (let attempt = 0; ; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429 || attempt >= 15) return response;
    await page.waitForTimeout(5_000);
  }
}

test("staff pages without a session show the sign-in page", async ({ page }) => {
  for (const path of STAFF_PAGES) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Sign in to the staff portal" })).toBeVisible();
    await expect(page).toHaveTitle("Sign in to the staff portal");
  }
});

test("an unknown address gets the same confirmation and no email", async ({ page }) => {
  await requestLink(page, "stranger@example.org");
  expect(await emailsTo("stranger@example.org")).toHaveLength(0);
});

test("sign in from the emailed link, see name, role and banner, sign out, link refused on reuse", async ({ page, browser }) => {
  // Request on one "device"...
  const before = (await emailsTo(E2E_ADMIN_EMAIL)).length;
  await requestLink(page, E2E_ADMIN_EMAIL);
  const link = await latestLinkFor(E2E_ADMIN_EMAIL, before);

  // ...open on another with no shared cookies (phone-to-laptop).
  const laptop = await browser.newContext();
  const tab = await laptop.newPage();
  const landing = await openLink(tab, link);
  await expect(tab).toHaveURL(/\/(roles)?$/);
  expect(landing?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(tab.getByTestId("today-greeting")).toBeVisible();
  await expect(tab.getByTestId("header-menu")).toContainText("Portal admin");

  // Banner on every staff page (E01-REQ-15).
  for (const path of STAFF_PAGES) {
    await tab.goto(path);
    await expect(tab.getByTestId("test-data-banner")).toContainText(BANNER);
  }

  // Sign out (E01-REQ-05), then the staff home needs sign-in again.
  await tab.getByTestId("header-menu-button").click();
  await tab.getByRole("button", { name: "Sign out" }).click();
  await expect(tab).toHaveURL(/\/sign-in$/);
  await tab.goto("/");
  await expect(tab).toHaveURL(/\/sign-in$/);

  // Second use of the same link is refused with the request form (E01-REQ-04).
  await openLink(tab, link);
  await expect(tab).toHaveURL(/\/sign-in\?error=/);
  await expect(tab.getByText(REFUSED)).toBeVisible();
  await expect(tab.getByLabel("Church email address")).toBeVisible();
  await tab.goto("/");
  await expect(tab).toHaveURL(/\/sign-in$/);
  await laptop.close();
});

test("every private response says noindex and robots.txt disallows all but /jobs", async ({ request }) => {
  for (const path of ["/sign-in", "/robots.txt", "/api/auth/get-session"]) {
    const response = await request.get(path);
    expect(response.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/User-Agent: \*[\s\S]*Disallow: \//i);
});

test("a used link opened while still signed in shows the refused message", async ({ page }) => {
  const before = (await emailsTo(E2E_ADMIN_EMAIL)).length;
  await requestLink(page, E2E_ADMIN_EMAIL);
  const link = await latestLinkFor(E2E_ADMIN_EMAIL, before);
  await openLink(page, link);
  await expect(page.getByTestId("today-greeting")).toBeVisible();

  await openLink(page, link);
  await expect(page).toHaveURL(/\/sign-in\?error=/);
  await expect(page.getByText(REFUSED)).toBeVisible();
  await expect(page.getByLabel("Church email address")).toBeVisible();
});

test("E01-REQ-06: a page render does not slide the session; the keep-alive route slides row and cookie", async ({ page }) => {
  const before = (await emailsTo(E2E_ADMIN_EMAIL)).length;
  await requestLink(page, E2E_ADMIN_EMAIL);
  const link = await latestLinkFor(E2E_ADMIN_EMAIL, before);

  // Open the link without a browser so no keep-alive script runs.
  let signIn = await page.request.get(link, { maxRedirects: 0 });
  for (let attempt = 0; signIn.status() === 429 && attempt < 15; attempt++) {
    await page.waitForTimeout(5_000);
    signIn = await page.request.get(link, { maxRedirects: 0 });
  }
  const cookie = signIn
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value.split(";")[0])
    .find((c) => c.startsWith("better-auth.session_token=") && c !== "better-auth.session_token=")!;
  expect(cookie).toBeTruthy();
  const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    // Age the session by two hours, past the one-hour update age.
    const aged = (
      await pool.query(
        `UPDATE "session" SET expires_at = now() + interval '7 days' - interval '2 hours'
         WHERE token = $1 RETURNING expires_at`,
        [token],
      )
    ).rows[0].expires_at as Date;
    const expiresAt = async () =>
      ((await pool.query(`SELECT expires_at FROM "session" WHERE token = $1`, [token])).rows[0].expires_at as Date).getTime();

    // Full page load (no RSC header): renders, but must not move the expiry.
    const home = await page.request.get("/", { headers: { cookie }, maxRedirects: 0 });
    expect(home.status()).toBe(200);
    expect(await home.text()).toMatch(/data-testid="app-role"[^>]*>Portal admin</);
    expect(await expiresAt()).toBe(aged.getTime());

    // The keep-alive route slides the row and re-sends the cookie.
    const keepAlive = await page.request.get("/api/auth/get-session", { headers: { cookie } });
    expect(keepAlive.status()).toBe(200);
    expect(await expiresAt()).toBeGreaterThan(aged.getTime() + 60 * 60_000);
    const refreshed = keepAlive
      .headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie")
      .map((h) => h.value);
    expect(refreshed.some((c) => c.startsWith("better-auth.session_token=") && /Max-Age=604800/i.test(c))).toBe(true);
  } finally {
    await pool.end();
  }
});

test("E01-REQ-06 / retro A10: client-side navigation between staff pages calls the session refresh once it is due", async ({ page }) => {
  test.setTimeout(120_000); // may wait out Better Auth's limit on link opens
  const before = (await emailsTo(E2E_ADMIN_EMAIL)).length;
  await requestLink(page, E2E_ADMIN_EMAIL);
  const link = await latestLinkFor(E2E_ADMIN_EMAIL, before);
  await page.clock.install(); // so the hour before the session can slide again can be skipped
  // The landing page's own keep-alive call, awaited before counting so it is not counted.
  const landingRefresh = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/get-session", {
    timeout: 110_000,
  });
  // Better Auth limits link opens per address; a limited open (429) never reaches the link.
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await landingRefresh;

  let refreshes = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/auth/get-session") refreshes += 1;
  });
  let documents = 0;
  page.on("request", (request) => {
    if (request.resourceType() === "document") documents += 1;
  });

  // Within the hour the auth route would change nothing, so it is not asked.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.waitForLoadState("networkidle");
  expect(refreshes).toBe(0);

  // Past the hour, the next navigation asks.
  await page.clock.fastForward("01:01:00");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Hiring" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect.poll(() => refreshes).toBe(1);
  // Both moves were client-side navigations, not full page loads.
  expect(documents).toBe(0);
});
