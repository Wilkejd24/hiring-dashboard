import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "preview.manager@example.org";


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


const TITLE = "Preview Worship Leader";
const DESC = "## Duties\n- Lead Sunday worship\n- Train volunteers\n\nSee [our site](https://example.org) for **more**.";

test("listing preview: buttons, staff-only preview page, link card metadata, share images and robots.txt", async ({ browser }) => {
  test.setTimeout(120_000);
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
    [uuidv7(), "Pia Preview", HM_EMAIL],
  );

  const context = await browser.newContext();
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createDraftRole(hm, TITLE);

  // E12-REQ-05: Preview listing on the Application step, with the saved-changes line while dirty.
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  await card.getByLabel("Public description").fill(DESC);
  await card.getByLabel("Department", { exact: true }).fill("Worship and Arts");
  await card.getByLabel("Location").fill("Main campus");
  await card.getByLabel("Employment type").selectOption("full_time");
  const link = hm.getByTestId("setup-step").getByRole("link", { name: "Preview listing (opens in a new tab)" });
  await expect(link).toHaveAttribute("href", `/roles/${roleId}/preview`);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(hm.getByTestId("preview-saved-note")).toHaveText("Preview shows your last saved changes.");
  await expectNoSeriousA11yIssues(hm);
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByTestId("preview-saved-note")).toHaveCount(0);
  await hm.goto(`/roles/${roleId}/setup?step=4`);
  await expect(hm.getByTestId("preview-listing")).toHaveCount(0);
  await hm.goto(`/roles/${roleId}/setup?step=5`);
  await expect(hm.getByTestId("setup-step").getByRole("link", { name: "Preview listing (opens in a new tab)" })).toHaveAttribute("href", `/roles/${roleId}/preview`);
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 1280, height: 900 });

  // E12-REQ-06: the preview of a Draft.
  const before = await pool.query(`SELECT (SELECT count(*) FROM application) AS apps, (SELECT count(*) FROM audit_event WHERE action LIKE 'intake.%') AS intake`);
  const applyRequests: string[] = [];
  hm.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/apply")) applyRequests.push(r.url());
  });
  const challenge: string[] = [];
  hm.on("request", (r) => {
    if (r.url().includes("challenges.cloudflare.com")) challenge.push(r.url());
  });
  await hm.goto(`/roles/${roleId}/preview`);
  const banner = hm.getByRole("region", { name: "Preview" });
  await expect(banner).toContainText("Preview");
  await expect(banner).toContainText("Draft");
  await expect(banner).toContainText("Only staff can see this page. Applying is turned off.");
  await expect(banner.getByRole("link", { name: "Back to setup" })).toHaveAttribute("href", `/roles/${roleId}/setup`);
  await expect(hm.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(hm.getByTestId("job-description").getByRole("heading", { level: 3, name: "Duties" })).toBeVisible();
  await expect(hm.getByTestId("job-description").getByRole("link", { name: "our site" })).toBeVisible();
  await expect(hm.getByRole("navigation", { name: "Main" })).toHaveCount(0); // no staff shell
  const submit = hm.getByRole("button", { name: "Submit application" });
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  await expect(hm.getByText("Turned off in preview")).toBeVisible();
  await hm.getByLabel("First name").focus();
  await expect(hm.getByLabel("First name")).toBeFocused();
  await hm.getByLabel("First name").fill("Made Up Person");
  await submit.click({ force: true });
  await hm.waitForTimeout(500);
  expect(applyRequests).toEqual([]);
  expect(challenge).toEqual([]);
  const shareSection = hm.getByTestId("share-card-section");
  await expect(shareSection.getByRole("heading", { name: "When you share the link" })).toBeVisible();
  await expect(shareSection).toContainText(`${TITLE} · Christ Community Church`);
  await expect(shareSection).toContainText("Texts, email and social posts show a card like this once the role is open.");
  await expect(shareSection).toContainText("Duties Lead Sunday worship");
  const imageOk = await shareSection.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 1200);
  expect(imageOk).toBe(true);
  expect((await hm.request.get(`/roles/${roleId}/preview/share-image`)).headers()["content-type"]).toBe("image/png");
  expect((await hm.request.get(`/roles/${roleId}/preview`)).headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await hm.reload();
  await expect(hm.getByRole("region", { name: "Preview" })).toBeVisible();
  await expectNoSeriousA11yIssues(hm);
  expect(await hm.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const after = await pool.query(`SELECT (SELECT count(*) FROM application) AS apps, (SELECT count(*) FROM audit_event WHERE action LIKE 'intake.%') AS intake`);
  expect(after.rows[0]).toEqual(before.rows[0]);
  await hm.setViewportSize({ width: 1280, height: 900 });

  // Signed out: the preview and its image need a staff session.
  const visitor = await browser.newContext();
  const guest = await visitor.newPage();
  await guest.goto(`/roles/${roleId}/preview`);
  await expect(guest).toHaveURL(/\/sign-in/);
  expect((await guest.request.get(`/roles/${roleId}/preview/share-image`)).status()).toBe(401);

  // E12-REQ-07/08: a Draft leaks nothing publicly.
  const draftPage = await guest.request.get(`/jobs/${roleId}`);
  const draftHtml = await draftPage.text();
  expect(draftHtml).not.toContain(TITLE);
  expect(draftHtml).toContain("<title>Job · Christ Community Church</title>");
  const listImage = await (await guest.request.get("/jobs/opengraph-image")).body();
  const draftImage = await guest.request.get(`/jobs/${roleId}/opengraph-image`);
  expect(draftImage.status()).toBe(200);
  expect(draftImage.headers()["content-type"]).toBe("image/png");
  expect((await draftImage.body()).equals(listImage)).toBe(true);

  // Open the role: the link card.
  await hm.goto(`/roles/${roleId}/setup?step=5`);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  const page = await visitor.newPage();
  const response = await page.goto(`/jobs/${roleId}`);
  expect(response?.headers()["x-robots-tag"]).toBeUndefined(); // E12-REQ-10: a listed job page may be indexed
  await expect(page).toHaveTitle(`${TITLE} · Christ Community Church`);
  const meta = (selector: string) => page.locator(selector).first().getAttribute("content");
  expect(await meta('meta[property="og:title"]')).toBe(`${TITLE} · Christ Community Church`);
  // Opening the role writes the posts; their one line then describes the link (the role has no line of its own).
  const hook = "AI draft: come and do work you'll see in people's lives.";
  await expect
    .poll(async () => {
      await page.reload();
      return meta('meta[property="og:description"]');
    })
    .toBe(hook);
  const description = (await meta('meta[property="og:description"]'))!;
  expect(description.length).toBeLessThanOrEqual(160);
  expect(description).not.toMatch(/[*#[\]]/);
  expect(await meta('meta[name="description"]')).toBe(description);
  expect(await meta('meta[property="og:type"]')).toBe("website");
  expect(await meta('meta[property="og:site_name"]')).toBe("Christ Community Church");
  expect(await meta('meta[property="og:url"]')).toMatch(new RegExp(`/jobs/${roleId}$`));
  expect(await meta('meta[property="og:image:width"]')).toBe("1200");
  expect(await meta('meta[property="og:image:height"]')).toBe("630");
  expect(await meta('meta[property="og:image:alt"]')).toBe(`${TITLE} at Christ Community Church`);
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
  const imageUrl = (await meta('meta[property="og:image"]'))!;
  expect(imageUrl).toMatch(/^http/);
  expect(imageUrl).toContain(`/jobs/${roleId}/opengraph-image`);
  const og = await guest.request.get(new URL(imageUrl).pathname + new URL(imageUrl).search);
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toBe("image/png");
  expect(og.headers()["cache-control"]).toContain("max-age=600");
  expect((await og.body()).equals(listImage)).toBe(false);

  // The staff preview shows the card with the same words as the link itself.
  await hm.goto(`/roles/${roleId}/preview`);
  await expect(hm.getByTestId("share-card")).toContainText(hook);

  // The list page's card.
  await page.goto("/jobs");
  await expect(page).toHaveTitle("Careers · Christ Community Church");
  expect(await meta('meta[property="og:description"]')).toBe("Open positions at Christ Community Church.");
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");

  // robots.txt is covered by search-visibility.spec.ts (E12-REQ-10).
  await visitor.close();
  await context.close();
  await pool.end();
});
