import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 2.6: readable type in the staff app (DESIGN.md "App typography (staff app)").
 * Every visible text element on each staff page uses the system sans, sentence case,
 * no wide letter spacing, no italic, at least 12px, and semibold under 14px.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const REFUSED = "You do not have permission to see this page.";
const TINA_EMAIL = "tina.typography@example.org";
const TINA_NAME = "Tina Typography";
const ROLE = "Children's Ministry Director";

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

/** Signs in through the emailed (captured) link; retries a rate-limited open. */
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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END)
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), name, email, appRole],
  );
}

async function addCandidate(page: Page, name: string) {
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

async function move(page: Page, item: { menu?: string; reopen?: boolean }, reason: string, verb: string) {
  if (item.reopen) {
    await page.getByRole("button", { name: "Reopen…" }).click();
  } else {
    await page.getByRole("button", { name: "Move ▾" }).click();
    await page.getByRole("menuitem", { name: item.menu!, exact: true }).click();
  }
  const dialog = page.getByTestId("move-dialog");
  await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: verb, exact: true }).click();
  await expect(dialog).toBeHidden();
}

type Violation = { rule: string; tag: string; text: string; value: string };

/**
 * One pass over every visible element with its own text, plus visible text inputs and
 * textareas: REQ-01, 03, 04, 06, 07, 08 (and no italic).
 */
async function typeViolations(page: Page): Promise<Violation[]> {
  return page.evaluate(() => {
    const out: { rule: string; tag: string; text: string; value: string }[] = [];
    const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "OPTION"]);
    const nonTextInputs = new Set(["hidden", "file", "checkbox", "radio"]);
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      if (skip.has(el.tagName)) continue;
      if (el.offsetParent === null) continue;
      const control =
        el.tagName === "TEXTAREA" || (el instanceof HTMLInputElement && !nonTextInputs.has(el.type));
      const own = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
      if (!own && !control) continue;
      const s = getComputedStyle(el);
      const text = control
        ? `${el.tagName.toLowerCase()}#${el.id || (el as HTMLInputElement).name}`
        : (el.textContent ?? "").trim().slice(0, 40);
      const add = (rule: string, value: string) => out.push({ rule, tag: el.tagName, text, value });
      const size = parseFloat(s.fontSize);
      const weight = Number(s.fontWeight);
      const brand = el.closest(".brand-headline") !== null;
      const muted = s.color === "rgb(107, 103, 98)";
      if (!s.fontFamily.startsWith("-apple-system")) add("REQ-01 sans", s.fontFamily);
      if (s.textTransform === "uppercase" && !brand) add("REQ-03 uppercase outside .brand-headline", s.textTransform);
      if (s.letterSpacing !== "normal" && parseFloat(s.letterSpacing) > 0.01 * size + 0.001) add("REQ-08 letter spacing", s.letterSpacing);
      if (s.fontStyle === "italic") add("REQ-05 no italic", s.fontStyle);
      if (size < 12) add("REQ-06 size >= 12px", s.fontSize);
      // Under 14px: 600+, except muted 13px labels at 500+ (DESIGN.md "Type").
      if (size < 14 && weight < 600 && !(muted && size >= 13 && weight >= 500)) add("REQ-07 weight >= 600 under 14px", `${s.fontSize} ${s.fontWeight}`);
      if (el.tagName === "H1" && !brand && (weight !== 700 || s.textTransform === "uppercase")) add("REQ-04 staff h1 700 sentence case", `${s.fontWeight} ${s.textTransform}`);
      if (el.tagName === "H1" && brand && s.textTransform !== "uppercase") add("REQ-04 brand headline uppercase", s.textTransform);
    }
    return out;
  });
}

async function expectReadableType(page: Page, name: string) {
  await expect(page.locator("h1").first(), name).toBeVisible();
  expect(await typeViolations(page), name).toEqual([]);
  // `.brand-headline` is for the public jobs titles only.
  expect(await page.locator(".brand-headline").count(), `${name}: brand headline`).toBe(0);
}

/** REQ-02: no page asks for a font file. */
function recordFontRequests(page: Page, into: string[]) {
  page.on("request", (r) => {
    if (r.resourceType() === "font" || /\/fonts\/|\.(ttf|otf|woff2?)(\?|$)/.test(r.url())) into.push(r.url());
  });
}

test("every staff page and the sign-in page use readable sans type (story 2.6)", async ({ browser }) => {
  test.setTimeout(240_000);
  const fonts: string[] = [];

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // This link request creates the admin when this spec runs first; after earlier specs it is harmless.
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect
    .poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount)
    .toBe(1);
  await addUser(pool, TINA_EMAIL, TINA_NAME, "interviewer");

  // Sign-in page, signed out.
  const signedOut = await browser.newContext();
  const visitor = await signedOut.newPage();
  recordFontRequests(visitor, fonts);
  await visitor.goto("/sign-in");
  await expectReadableType(visitor, "Sign-in");
  // The public jobs page keeps the uppercase Black headline, and only it. It alone
  // has its own (self-hosted) fonts, so it is opened on a page REQ-02 doesn't watch.
  const jobsVisitor = await signedOut.newPage();
  await jobsVisitor.goto("/jobs");
  const jobsTitle = jobsVisitor.locator("h1.brand-headline");
  await expect(jobsTitle).toHaveCount(1);
  await expect(jobsTitle).toHaveCSS("text-transform", "uppercase");
  await expect(jobsTitle).toHaveCSS("font-weight", "900");
  await signedOut.close();

  // An interviewer is refused the Users page: a refused entry in the access log.
  const tinaContext = await browser.newContext();
  const tina = await tinaContext.newPage();
  await signIn(tina, TINA_EMAIL);
  await tina.goto("/settings/users");
  await expect(tina.getByText(REFUSED)).toBeVisible();
  await tinaContext.close();

  // The admin opens a role with one candidate declined then reopened, and one declined.
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  recordFontRequests(admin, fonts);
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.getByRole("button", { name: "+ New role" }).click();
  await admin.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await admin.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(admin).toHaveURL(/\/setup$/);
  const roleUrl = admin.url().replace(/\/setup$/, "");
  await expectReadableType(admin, "Role setup");
  await admin.getByRole("button", { name: "Role menu" }).click();
  await admin.getByRole("menuitem", { name: "Open role…" }).click();
  await admin.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(admin.getByTestId("role-status").first()).toHaveText("Open");
  await admin.goto(roleUrl);
  const ruthUrl = await addCandidate(admin, "Ruth Ortega");
  await move(admin, { menu: "Decline…" }, "Not enough experience with volunteers", "Decline");
  await expect(admin.getByTestId("profile-outcome")).toHaveText("Declined");
  await move(admin, { reopen: true }, "Declined by mistake", "Reopen");
  await expect(admin.getByTestId("profile-stage")).toHaveText("Applied");
  await admin.goto(roleUrl);
  const samUrl = await addCandidate(admin, "Sam Ito");
  await move(admin, { menu: "Decline…" }, "Moved out of state", "Decline");
  await expect(admin.getByTestId("profile-outcome")).toHaveText("Declined");

  // Roles list. REQ-09: counts and dates use tabular figures.
  await admin.goto("/roles");
  await expectReadableType(admin, "Roles");
  const roleRow = admin.getByTestId("role-row").filter({ hasText: ROLE });
  await expect(roleRow.getByTestId("role-row-count")).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(roleRow.locator("td").last()).toHaveCSS("font-variant-numeric", "tabular-nums");

  // The role's candidate list.
  await admin.goto(roleUrl);
  await expectReadableType(admin, "Role");
  const candidateRow = admin.getByTestId("candidate-row").filter({ hasText: "Ruth Ortega" });
  await expect(candidateRow.getByTestId("document-count")).toHaveCSS("font-variant-numeric", "tabular-nums");
  // The date added; the cell after it holds the row's menu.
  await expect(candidateRow.locator("td").nth(-2)).toHaveCSS("font-variant-numeric", "tabular-nums");

  // The import page (story 2.4), step 1 with the published columns.
  await admin.goto(`${roleUrl}/import`);
  await expectReadableType(admin, "Import");
  await admin.goto(roleUrl);

  // The add-candidate dialog.
  await admin.getByRole("button", { name: "+ Add candidate" }).click();
  await expect(admin.getByTestId("add-candidate-dialog")).toBeVisible();
  await expectReadableType(admin, "Add-candidate dialog");
  await admin.keyboard.press("Escape");

  // The reopened profile. REQ-05: the reason is upright with a left rule.
  await admin.goto(`${ruthUrl}?tab=activity`);
  await expectReadableType(admin, "Profile (reopened)");
  const reason = admin.getByTestId("history-reason").filter({ hasText: "Not enough experience with volunteers" });
  await expect(reason).toHaveCSS("font-style", "normal");
  expect(parseFloat(await reason.evaluate((el) => getComputedStyle(el).borderLeftWidth))).toBeGreaterThan(0);

  // The declined profile (Reason label, outcome badge).
  await admin.goto(samUrl);
  await expect(admin.getByTestId("profile-outcome-reason")).toContainText("Moved out of state");
  await expectReadableType(admin, "Profile (declined)");

  // Search results with a snippet, and with none (story 2.5).
  await admin.goto("/search?q=Ruth");
  await expect(admin.getByTestId("search-result").first()).toBeVisible();
  await expectReadableType(admin, "Search");
  await admin.goto("/search?q=Zyzzogeton");
  await expect(admin.getByTestId("search-empty")).toBeVisible();
  await expectReadableType(admin, "Search (no results)");

  // Users.
  await admin.goto("/settings/users");
  await expectReadableType(admin, "Users");

  // Access log. REQ-10: outcome badges in words.
  await admin.goto("/settings/access-log");
  await expectReadableType(admin, "Access log");
  const outcomes = await admin.getByTestId("access-log-outcome").allTextContents();
  expect(outcomes).toContain("Allowed");
  // Tina's refusal is older than the first page of 50 (E07-REQ-103), so look it up by who did it.
  const tinaId = (await pool.query(`SELECT id FROM "user" WHERE email = $1`, [TINA_EMAIL])).rows[0].id as string;
  await admin.goto(`/settings/access-log?user=${tinaId}`);
  await expectReadableType(admin, "Access log (one person)");
  const tinaOutcomes = await admin.getByTestId("access-log-outcome").allTextContents();
  expect(tinaOutcomes).toContain("Refused");
  expect([...outcomes, ...tinaOutcomes].every((o) => o === "Allowed" || o === "Refused")).toBe(true);

  expect(fonts).toEqual([]);
  // REQ-02: the app serves no font file.
  expect((await admin.request.get("/fonts/RobotoMono-VariableFont_wght.ttf")).status()).toBe(404);
  await adminContext.close();
  await pool.end();
});
