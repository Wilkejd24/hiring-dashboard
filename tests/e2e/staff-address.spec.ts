import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer, request as forward, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { staffHostAnswer, withOwnHost } from "../../src/http/staff-host";
import config, { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 19.13: the portal on a second local host. The suite's own server has no `STAFF_URL`, so this starts the same
 * build again with it, behind a small stand-in for the Worker entry: the entry's own two functions, then the app.
 */
const APP_PORT = 3101;
const PORT = 3102;
const JOBS = `http://localhost:${PORT}`;
const STAFF = `http://staff.localhost:${PORT}`;
const ENV = { BETTER_AUTH_URL: JOBS, STAFF_URL: STAFF };

let app: ChildProcess;
let entry: Server;

test.beforeAll(async () => {
  const { env } = config.webServer as { env: Record<string, string> };
  app = spawn("node_modules/.bin/next", ["start", "-p", String(APP_PORT)], { env: { ...process.env, ...env, ...ENV }, stdio: "ignore" });
  entry = createServer((incoming, outgoing) => {
    const headers = new Headers(Object.entries(incoming.headers).map(([name, value]): [string, string] => [name, String(value)]));
    const request = withOwnHost(new Request(`http://${incoming.headers.host}${incoming.url}`, { method: incoming.method, headers }), ENV);
    const early = staffHostAnswer(request, ENV);
    if (early) {
      incoming.resume();
      outgoing.writeHead(early.status, Object.fromEntries(early.headers));
      void early.text().then((body) => outgoing.end(body));
      return;
    }
    const onward = forward({ port: APP_PORT, method: incoming.method, path: incoming.url, headers: Object.fromEntries(request.headers) }, (answer) => {
      outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(outgoing);
    });
    onward.on("error", () => outgoing.destroy());
    incoming.pipe(onward);
  });
  await new Promise<void>((resolve) => entry.listen(PORT, resolve));
  await expect.poll(() => fetch(`${JOBS}/robots.txt`).then((r) => r.status, () => 0), { timeout: 30_000 }).toBe(200);
});

test.afterAll(async () => {
  entry?.closeAllConnections();
  entry?.close();
  app?.kill();
});

async function linksTo(address: string): Promise<string[]> {
  const raw = await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "");
  const messages = raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; text: string });
  return messages.filter((m) => m.to === address).flatMap((m) => m.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/) ?? []);
}

/** Better Auth limits link opens from one client; a limited open never reaches the link, so wait and retry. */
async function openLink(page: Page, link: string) {
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) return;
    await page.waitForTimeout(5_000);
  }
}

test("staff sign in on their own address; the job pages stay on the first one", async ({ browser }) => {
  test.setTimeout(180_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();

  // A visitor who types the bare address gets the jobs, and nothing there points at the staff address.
  await page.goto(`${JOBS}/`);
  await expect(page).toHaveURL(`${JOBS}/jobs`);
  await expect(page.getByRole("heading", { name: "Join our team" })).toBeVisible();
  await expect(page.locator(`a[href^="${STAFF}"]`)).toHaveCount(0);

  // An old bookmark of the sign-in page goes to the staff address, whose link to the jobs leads back.
  await page.goto(`${JOBS}/sign-in`);
  await expect(page).toHaveURL(`${STAFF}/sign-in`);
  await page.getByRole("link", { name: "See open positions" }).click();
  await expect(page).toHaveURL(`${JOBS}/jobs`);

  // The emailed link is on the staff address.
  await page.goto(`${JOBS}/sign-in`);
  await expect(page).toHaveURL(`${STAFF}/sign-in`);
  const before = (await linksTo(E2E_ADMIN_EMAIL)).length;
  await page.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("a sign-in link is on its way");
  await expect.poll(async () => (await linksTo(E2E_ADMIN_EMAIL)).length).toBeGreaterThan(before);
  const link = (await linksTo(E2E_ADMIN_EMAIL)).at(-1)!;
  expect(new URL(link).origin).toBe(STAFF);

  // Opened as a link sent before the switch would be, on the jobs address: signed in on the staff one only.
  await openLink(page, link.replace(STAFF, JOBS));
  await expect(page).toHaveURL(`${STAFF}/`);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  const sessions = (await context.cookies()).filter((c) => c.name.endsWith("session_token"));
  expect(sessions.map((c) => c.domain)).toEqual(["staff.localhost"]);

  // A form saves there, and the role's public links are the jobs address's.
  await page.goto(`${STAFF}/roles`);
  await page.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = page.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill("Two Address Organist");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(new RegExp(`^${STAFF}/roles/[0-9a-f-]+/setup$`));
  const roleId = page.url().match(/roles\/([0-9a-f-]+)\//)![1]!;
  await pool.query(`UPDATE role SET status = 'open', takes_applications = true WHERE id = $1`, [roleId]);
  await page.goto(`${JOBS}/roles/${roleId}`);
  await expect(page).toHaveURL(`${STAFF}/roles/${roleId}`);
  await expect(page.getByTestId("view-posting")).toHaveAttribute("href", `${JOBS}/jobs/${roleId}`);
  await page.getByTestId("copy-posting-link").click();
  await expect(page.getByTestId("saved-message")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${JOBS}/jobs/${roleId}`);

  // The job page opens on the first host, whichever one is asked.
  for (const host of [JOBS, STAFF]) {
    await page.goto(`${host}/jobs/${roleId}`);
    await expect(page).toHaveURL(`${JOBS}/jobs/${roleId}`);
    await expect(page.getByRole("heading", { name: "Two Address Organist", level: 1 })).toBeVisible();
  }

  // A page of one address cannot save on the other, though a browser sends the cookie along (the two are one site).
  const [crossed] = await Promise.all([
    page.waitForResponse((r) => r.url() === `${STAFF}/roles` && r.request().method() === "POST"),
    page.evaluate((url) => fetch(url, { method: "POST", mode: "no-cors", credentials: "include", body: "x" }).then(() => null), `${STAFF}/roles`),
  ]);
  expect(crossed.status()).toBe(403);

  // Settings still previews the list the church website embeds, and its code names the jobs address.
  await page.goto(`${STAFF}/settings/website`);
  await expect(page.getByTestId("snippet-link")).toHaveValue(`${JOBS}/jobs?source=website`);
  await expect(page.frameLocator("[data-testid=kit-preview]").getByRole("link", { name: /Two Address Organist/ })).toBeVisible();

  await pool.query(`UPDATE role SET status = 'draft', takes_applications = false WHERE id = $1`, [roleId]);
  await context.close();
  await pool.end();
});
