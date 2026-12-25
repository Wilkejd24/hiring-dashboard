import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

/** Story 19.12: the script files of the menu's pages are fetched once a page is quiet; no page is asked for. */

async function linksFor(address: string): Promise<string[]> {
  const text = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { to: string; text: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
}

async function signIn(page: Page) {
  const before = (await linksFor(E2E_ADMIN_EMAIL)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await linksFor(E2E_ADMIN_EMAIL)).length).toBeGreaterThan(before);
  const link = (await linksFor(E2E_ADMIN_EMAIL)).at(-1)!;
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await page.goto(link))?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

test("the menu's page code is fetched ahead, without asking for any page, and not on data saver", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  await signIn(page);

  const asked: { path: string; page: boolean }[] = [];
  page.on("request", (r) => void asked.push({ path: new URL(r.url()).pathname, page: !!r.headers()["rsc"] || r.resourceType() === "document" }));
  await page.goto("/", { waitUntil: "networkidle" });
  const list = (await (await page.request.get("/page-code.json")).json()) as Record<string, string[]>;
  const menu = await page.locator("[data-staff] nav a[href]").evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
  const wanted = [...new Set(menu.flatMap((href) => list[href] ?? []))];
  expect(wanted.length).toBeGreaterThan(0);
  await expect.poll(() => wanted.filter((file) => !asked.some((a) => a.path === file))).toEqual([]);
  // Nothing of any page's data: the only page asked for is the one opened.
  expect(asked.filter((a) => a.page).map((a) => a.path)).toEqual(["/"]);

  const saving = await browser.newContext({ storageState: await page.context().storageState() });
  await saving.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true }));
  const other = await saving.newPage();
  let listed = false;
  other.on("request", (r) => void (r.url().endsWith("/page-code.json") && (listed = true)));
  await other.goto("/", { waitUntil: "networkidle" });
  await other.waitForTimeout(2000);
  expect(listed).toBe(false);
});

test("a missing or out-of-date list means no code ahead, never an error", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  await signIn(page);
  const failed: string[] = [];
  page.on("pageerror", (e) => void failed.push(e.message));

  let asked = 0;
  await page.route("**/page-code.json", (route) => (asked++, route.fulfill({ status: 404, contentType: "text/html", body: "<p>Not found</p>" })));
  await page.goto("/", { waitUntil: "networkidle" });
  // The page open since signing in may ask once too.
  await expect.poll(() => asked).toBeGreaterThan(0);

  let gone = 0;
  await page.unroute("**/page-code.json");
  await page.route("**/page-code.json", (route) => route.fulfill({ json: { "/today": ["/_next/static/chunks/gone-a.js", "/_next/static/chunks/gone-b.js"] } }));
  await page.route("**/gone-*.js", (route) => (gone++, route.fulfill({ status: 404, body: "" })));
  await page.goto("/", { waitUntil: "networkidle" });
  await expect.poll(() => gone).toBe(1);
  await page.waitForTimeout(1000);
  // The first file that is gone ends it.
  expect(gone).toBe(1);
  expect(failed).toEqual([]);
});
