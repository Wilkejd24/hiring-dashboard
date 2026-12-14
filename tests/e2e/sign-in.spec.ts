import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const REFUSED = "That sign-in link has expired or was already used.";
const BANNER = "Test data only.";

/** Every page in the (staff) group. Add new staff pages here. */
const STAFF_PAGES = ["/"];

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

test("staff pages without a session show the sign-in page", async ({ page }) => {
  for (const path of STAFF_PAGES) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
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
  const landing = await tab.goto(link);
  await expect(tab).toHaveURL(/\/$/);
  expect(landing?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(tab.getByRole("heading", { name: "Welcome, Admin" })).toBeVisible();
  await expect(tab.getByTestId("app-role")).toHaveText("Admin");

  // Banner on every staff page (E01-REQ-15).
  for (const path of STAFF_PAGES) {
    await tab.goto(path);
    await expect(tab.getByTestId("test-data-banner")).toContainText(BANNER);
  }

  // Sign out (E01-REQ-05), then the staff home needs sign-in again.
  await tab.getByRole("button", { name: "Sign out" }).click();
  await expect(tab).toHaveURL(/\/sign-in$/);
  await tab.goto("/");
  await expect(tab).toHaveURL(/\/sign-in$/);

  // Second use of the same link is refused with the request form (E01-REQ-04).
  await tab.goto(link);
  await expect(tab).toHaveURL(/\/sign-in\?error=/);
  await expect(tab.getByText(REFUSED)).toBeVisible();
  await expect(tab.getByLabel("Church email address")).toBeVisible();
  await tab.goto("/");
  await expect(tab).toHaveURL(/\/sign-in$/);
  await laptop.close();
});

test("every response says noindex and robots.txt disallows all", async ({ request }) => {
  for (const path of ["/sign-in", "/robots.txt", "/fonts/RobotoMono-VariableFont_wght.ttf", "/api/auth/get-session"]) {
    const response = await request.get(path);
    expect(response.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/User-Agent: \*\s+Disallow: \//i);
});
