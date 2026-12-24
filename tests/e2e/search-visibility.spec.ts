import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "search.manager@example.org";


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

async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
  await page.goto("/roles");
}

async function createDraftRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  return hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
}

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}



const DESC = "## Duties\n- Lead Sunday worship\n- Train volunteers\n\nSee [our site](https://example.org). <script>alert(1)</script>";

test("search visibility: indexable job pages, private pages stay hidden, sitemap, JobPosting data and 404", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Sue Search", HM_EMAIL],
  );
  const context = await browser.newContext();
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const first = await createOpenRole(hm, "Visibility Worship Leader");
  const second = await createOpenRole(hm, "Visibility Youth Pastor");
  const offline = await createOpenRole(hm, "Visibility Offline Role");
  const draft = await createDraftRole(hm, "Visibility Secret Draft");
  await pool.query(`UPDATE role SET takes_applications = false`);
  await pool.query(`UPDATE role SET takes_applications = true, public_description = $2, department = 'Worship and Arts', location = 'Main campus', employment_type = 'part_time' WHERE id = $1`, [first, DESC]);
  await pool.query(`UPDATE role SET takes_applications = true, public_description = 'Remote youth work.', location = 'Remote' WHERE id = $1`, [second]);
  await pool.query(`UPDATE role SET public_description = 'Offline text' WHERE id = ANY($1)`, [[offline, draft]]);

  const guest = await (await browser.newContext()).newPage();

  // E12-REQ-10: the open pages carry no noindex.
  for (const path of ["/jobs", `/jobs/${first}`, `/jobs/${first}/opengraph-image`, "/jobs/opengraph-image", "/sitemap.xml"]) {
    const response = await guest.request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["x-robots-tag"], path).toBeUndefined();
    expect(response.headers()["strict-transport-security"], path).toBeTruthy();
  }
  const listed = await guest.goto(`/jobs/${first}`);
  expect(listed?.status()).toBe(200);
  await expect(guest.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex|nofollow/);
  await expect(guest.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/jobs/${first}$`));
  await guest.goto("/jobs?department=Operations");
  await expect(guest.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/jobs$/);
  await expect(guest.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex|nofollow/);
  // Private pages keep the noindex meta too.
  await guest.goto("/sign-in");
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // E12-REQ-10: everything else stays noindex.
  const jobsApply = await guest.request.fetch(`/jobs/${first}/apply`, { method: "GET" });
  expect(jobsApply.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  for (const path of ["/my", "/sign-in", "/roles", "/robots.txt", "/embed/jobs", "/api/auth/get-session", "/"]) {
    expect((await guest.request.get(path)).headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
  expect((await hm.request.get(`/roles/${first}/preview`)).headers()["x-robots-tag"]).toBe("noindex, nofollow");
  expect((await hm.request.get(`/roles/${first}/setup`)).headers()["x-robots-tag"]).toBe("noindex, nofollow");

  // E12-REQ-10: robots.txt.
  const robots = await (await guest.request.get("/robots.txt")).text();
  expect(robots).toMatch(/User-Agent: \*\s+Allow: \/jobs\s+Allow: \/sitemap\.xml\s+Allow: \/church-logo\.png\s+Disallow: \//i);
  expect(robots).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/i);
  expect(robots).not.toMatch(/User-Agent: (?!\*)/i);

  // E12-REQ-11: the sitemap names /jobs and exactly the two listed jobs.
  const sitemap = await (await guest.request.get("/sitemap.xml")).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname).sort();
  expect(urls).toEqual(["/jobs", `/jobs/${first}`, `/jobs/${second}`].sort());
  expect(sitemap).toContain("<lastmod>");
  for (const hidden of [offline, draft]) expect(sitemap).not.toContain(hidden);
  expect(sitemap).not.toContain("/roles/");

  // E12-REQ-12: one valid JobPosting.
  await guest.goto(`/jobs/${first}`);
  const scripts = await guest.locator('script[type="application/ld+json"]').allTextContents();
  expect(scripts).toHaveLength(1);
  expect(scripts[0]).not.toContain("<");
  const data = JSON.parse(scripts[0]!);
  expect(data).toMatchObject({
    "@type": "JobPosting",
    title: "Visibility Worship Leader",
    employmentType: "PART_TIME",
    directApply: true,
    hiringOrganization: { name: "Christ Community Church - RCA", sameAs: "https://www.ccconbell.com" },
    jobLocation: { address: { streetAddress: "13400 Bell Road", addressLocality: "Lemont", addressRegion: "IL", postalCode: "60439", addressCountry: "US" } },
  });
  expect(data.url).toMatch(new RegExp(`/jobs/${first}$`));
  expect(data.datePosted).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(data.description).toContain("<h3>Duties</h3>");
  expect(data.description).not.toMatch(/<script/i);
  const logo = await guest.request.get(new URL(data.hiringOrganization.logo).pathname);
  expect(logo.status()).toBe(200);
  expect(logo.headers()["content-type"]).toBe("image/png");
  await guest.goto(`/jobs/${second}`);
  expect(JSON.parse((await guest.locator('script[type="application/ld+json"]').textContent())!)).toMatchObject({ jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { name: "US" } });
  await hm.goto(`/roles/${first}/preview`);
  await expect(hm.locator('script[type="application/ld+json"]')).toHaveCount(0);

  // E12-REQ-13: unlisted job pages are a 404 with the friendly page and no title leak.
  for (const id of [draft, offline, uuidv7(), "not-a-uuid"]) {
    const response = await guest.goto(`/jobs/${id}`);
    expect(response?.status(), id).toBe(404);
    await expect(guest.getByTestId("not-taking-applications")).toContainText("isn't taking applications");
    await expect(guest.getByRole("heading", { name: "Join our team", level: 1 })).toBeVisible();
    await expect(guest.getByRole("link", { name: "See open positions" })).toHaveAttribute("href", "/jobs");
    for (const tag of await guest.locator('meta[name="robots"]').all()) await expect(tag).toHaveAttribute("content", /noindex/);
    const html = await guest.content();
    expect(html).not.toContain("Visibility Secret Draft");
    expect(html).not.toContain('application/ld+json');
  }
  await expectNoSeriousA11yIssues(guest);
  await pool.end();
});
