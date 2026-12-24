import { readFile } from "node:fs/promises";
import { chromium, expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "kit.manager@example.org";
const IVY_EMAIL = "kit.interviewer@example.org";
const WORSHIP = "Worship & Arts";
const KIDS = "Children and Youth";

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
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

/** A page on another origin that frames the given paths of the app, served by a route so no real site is touched. */
async function framed(origin: string, paths: string[]) {
  // A public https page may not reach localhost in Chromium; switch that check off for this one browser only.
  const browser = await chromium.launch({ args: ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessForNavigations"] });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route(`${origin}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Church site</title><body>${paths.map((p, i) => `<iframe name="f${i}" src="${E2E_BASE_URL}${p}" width="600" height="400"></iframe>`).join("")}</body>`,
    }),
  );
  await page.goto(`${origin}/careers`);
  return { browser, context, page };
}

const blocked = (page: Page, name: string) => page.frames().find((f) => f.name() === name)?.url().startsWith("chrome-error:") ?? false;

test("website kit: embed page, framing headers, Settings > Website and copy", async ({ browser }) => {
  test.setTimeout(420_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  for (const [email, name, role] of [
    [HM_EMAIL, "Kit Manager", "hiring_manager"],
    [IVY_EMAIL, "Kit Interviewer", "interviewer"],
  ]) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role]);
  }

  const hmContext = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  const baseId = await createOpenRole(hm, "Kit Worship Leader");
  const clone = async (title: string, department: string | null, location: string | null, type: string | null, status: string) => {
    const id = uuidv7();
    await pool.query(
      `INSERT INTO role (id, title, status, takes_applications, public_description, department, location, employment_type, created_by)
       SELECT $1, $2, $8, true, $3, $4, $5, $6, created_by FROM role WHERE id = $7`,
      [id, title, `${title}: a short description.`, department, location, type, baseId, status],
    );
    await pool.query(
      `INSERT INTO role_setup_version (id, role_id, version, definition, locked_at, created_by, created_at)
       SELECT $1, $2, 1, definition, locked_at, created_by, now() FROM role_setup_version WHERE role_id = $3 AND version = 1`,
      [uuidv7(), id, baseId],
    );
    return id;
  };
  await pool.query(`UPDATE role SET takes_applications = true, department = $2, location = 'Main campus', employment_type = 'full_time', public_description = 'Leads worship.' WHERE id = $1`, [baseId, WORSHIP]);
  const kidsId = await clone("Kit Kids Coordinator", KIDS, "Main campus", "part_time", "open");
  await clone("Kit Draft Role", WORSHIP, null, null, "draft");
  // Only the Kit roles are listed from here on (other specs leave their own open roles behind).
  await pool.query(`UPDATE role SET takes_applications = false WHERE title NOT LIKE 'Kit %'`);

  // E13-REQ-10: the list, with no church header; E13-REQ-11 headers.
  const visitor = await (await browser.newContext()).newPage();
  const response = await visitor.goto("/embed/jobs");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toMatch(/^frame-ancestors 'self' https:\/\/www\.ccconbell\.com /);
  expect(headers["x-frame-options"]).toBeUndefined();
  expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(visitor).toHaveTitle(/Open positions/);
  await expect(visitor.getByTestId("embed-job")).toHaveCount(2);
  await expect(visitor.getByRole("banner")).toHaveCount(0);
  await expect(visitor.getByRole("contentinfo")).toHaveCount(0);
  const worshipRow = visitor.getByTestId("embed-job").filter({ hasText: "Kit Worship Leader" });
  await expect(worshipRow).toContainText(WORSHIP);
  await expect(worshipRow).toContainText("Main campus");
  await expect(worshipRow).toContainText("Full-time");
  await expect(worshipRow).toHaveAttribute("href", `/jobs/${baseId}?source=website`);
  await expect(worshipRow).toHaveAttribute("target", "_blank");
  await expect(worshipRow).toHaveAttribute("rel", "noopener");
  await expect(visitor.getByText("Kit Draft Role")).toHaveCount(0);
  await expect(visitor.getByTestId("embed-all")).toHaveAttribute("href", "/jobs?source=website");
  await expect(visitor.getByTestId("embed-all")).toContainText("See all open positions");
  await expectNoSeriousA11yIssues(visitor);
  await visitor.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(visitor);
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Department filter: exact, case-insensitive; unknown shows the empty state.
  await visitor.goto(`/embed/jobs?department=${encodeURIComponent(KIDS.toUpperCase())}`);
  await expect(visitor.getByTestId("embed-job")).toHaveCount(1);
  await expect(visitor.getByTestId("embed-job")).toContainText("Kit Kids Coordinator");
  await expect(visitor.getByTestId("embed-job")).toHaveAttribute("href", `/jobs/${kidsId}?source=website`);
  await visitor.goto("/embed/jobs?department=Nonexistent");
  await expect(visitor.getByText("No open positions right now")).toBeVisible();
  await expect(visitor.getByTestId("embed-all")).toBeVisible();

  // E13-REQ-01 (embed part): the page's own source replaces "website", normalized.
  await visitor.goto("/embed/jobs?source=News%20Letter%3Cb%3E");
  await expect(visitor.getByTestId("embed-job").first()).toHaveAttribute("href", /\?source=newsletterb$/);
  await visitor.goto("/embed/jobs?utm_source=Indeed");
  await expect(visitor.getByTestId("embed-all")).toHaveAttribute("href", "/jobs?source=indeed");

  // E13-REQ-11: every other path refuses to be framed.
  for (const path of ["/jobs", `/jobs/${baseId}`, "/roles", "/settings/website", "/sign-in"]) {
    const r = await visitor.request.get(path, { maxRedirects: 0 });
    expect(r.headers()["content-security-policy"], path).toBe("frame-ancestors 'self'");
    expect(r.headers()["x-frame-options"], path).toBe("SAMEORIGIN");
  }

  // A page on the church site frames the list; a staff page and the list on another site are blocked.
  const church = await framed("https://www.ccconbell.com", ["/embed/jobs", "/roles", "/jobs"]);
  await expect(church.page.frameLocator("iframe[name=f0]").getByTestId("embed-job")).toHaveCount(2);
  await expect.poll(() => blocked(church.page, "f1")).toBe(true);
  await expect.poll(() => blocked(church.page, "f2")).toBe(true);
  await church.browser.close();
  const other = await framed("https://other-site.example", ["/embed/jobs"]);
  await expect.poll(() => blocked(other.page, "f0")).toBe(true);
  await other.browser.close();

  // E13-REQ-12: the tab shows for the hiring manager only; the interviewer is refused.
  await hm.goto("/settings/templates");
  const tabs = hm.getByRole("navigation", { name: "Hiring settings" });
  await expect(tabs.getByRole("link", { name: "Job listings page" })).toBeVisible();
  await tabs.getByRole("link", { name: "Job listings page" }).click();
  await expect(hm).toHaveURL(/\/settings\/website$/);
  await expect(hm.getByRole("heading", { name: "Job listings page", level: 2 })).toBeVisible();
  const ivyContext = await browser.newContext();
  const ivy = await ivyContext.newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto("/settings/website");
  await expect(ivy.getByTestId("refused")).toBeVisible();
  await expect(ivy.getByRole("link", { name: "Job listings page" })).toHaveCount(0);
  await ivyContext.close();

  // Snippets use the configured origin, not the request host.
  await expect(hm.getByTestId("snippet-link")).toHaveValue(`${E2E_BASE_URL}/jobs?source=website`);
  const button = await hm.getByTestId("snippet-button").inputValue();
  expect(button).toContain(`href="${E2E_BASE_URL}/jobs?source=website"`);
  expect(button).toContain("background:#A65A31");
  expect(button).toContain('target="_blank"');
  expect(button).toContain("See open positions");
  expect(button).not.toContain("<script");
  await expect(hm.getByTestId("snippet-embed")).toHaveValue(
    `<iframe src="${E2E_BASE_URL}/embed/jobs" title="Open positions at Christ Community Church" width="100%" height="520" loading="lazy" style="border:0;"></iframe>`,
  );
  await expect(hm.getByRole("heading", { name: "Add it to The Church Co" })).toBeVisible();

  // The picker rewrites the snippet and the preview follows.
  await expect(hm.getByTestId("kit-department").locator("option")).toHaveText(["All departments", KIDS, WORSHIP]);
  await hm.getByTestId("kit-department").selectOption(WORSHIP);
  await expect(hm.getByTestId("snippet-embed")).toHaveValue(new RegExp(`src="${E2E_BASE_URL}/embed/jobs\\?department=Worship%20%26%20Arts"`));
  const preview = hm.frameLocator('iframe[data-testid="kit-preview"]');
  await expect(preview.getByTestId("embed-job")).toHaveCount(1);
  await expect(preview.getByTestId("embed-job")).toContainText("Kit Worship Leader");
  await hm.getByTestId("kit-department").selectOption("");
  await expect(preview.getByTestId("embed-job")).toHaveCount(2);

  // E13-REQ-13: Copy puts the exact snippet on the clipboard and announces "Copied".
  for (const id of ["snippet-link", "snippet-button", "snippet-embed"]) {
    await hm.getByTestId(`${id}-copy`).click();
    expect(await hm.evaluate(() => navigator.clipboard.readText())).toBe(await hm.getByTestId(id).inputValue());
    await expect(hm.getByTestId(`${id}-copy`)).toHaveText("Copied");
    await expect(hm.getByRole("status").filter({ hasText: "Copied" }).last()).toBeVisible();
  }
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  expect(await hm.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // The clipboard failing selects the text for a hand copy.
  await hm.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) }, configurable: true });
  });
  await hm.getByTestId("snippet-link-copy").click();
  await expect(hm.getByRole("status").filter({ hasText: "Copy did not work" })).toBeVisible();
  expect(await hm.evaluate(() => document.getSelection()?.toString() || (document.activeElement as HTMLTextAreaElement).value.substring((document.activeElement as HTMLTextAreaElement).selectionStart!, (document.activeElement as HTMLTextAreaElement).selectionEnd!))).toBe(`${E2E_BASE_URL}/jobs?source=website`);

  // Empty state on the live embed, then restore nothing: other specs set their own roles.
  await pool.query(`UPDATE role SET takes_applications = false`);
  await visitor.setViewportSize({ width: 1280, height: 720 });
  await visitor.goto("/embed/jobs");
  await expect(visitor.getByText("No open positions right now")).toBeVisible();
  await expect(visitor.getByTestId("embed-all")).toHaveAttribute("href", "/jobs?source=website");
  await expectNoSeriousA11yIssues(visitor);
  await pool.end();
});
