import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "markdown.manager@example.org";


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

const MD = [
  "## Duties",
  "- Lead Sunday worship",
  "- Train volunteers",
  "",
  "**Key** *note* https://example.org/apply",
  "",
  "<script>window.__xss = 1</script>",
  "",
  "<img src=x onerror=\"window.__xss = 2\">",
  "",
  "[bad](javascript:window.__xss=3) and [Email us](mailto:jobs@example.org)",
  "# Big heading",
].join("\n");

test("markdown descriptions: toolbar, tabs, save, safe public rendering and accessibility", async ({ browser }) => {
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
    [uuidv7(), "Mark Down", HM_EMAIL],
  );

  const context = await browser.newContext();
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createOpenRole(hm, "Markdown Worship Leader");
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  const area = card.getByLabel("Public description");
  await expect(card.getByText("Markdown formatting is supported. Anyone can read this on the jobs page.")).toBeVisible();

  // Toolbar: Ctrl+B, lists, link and undo.
  const toolbar = card.getByRole("toolbar", { name: "Formatting" });
  await area.fill("Duties");
  await area.selectText();
  await area.press("Control+b");
  await expect(area).toHaveValue("**Duties**");
  await area.press("Control+z");
  await expect(area).toHaveValue("Duties");
  await area.fill("One\nTwo");
  await area.selectText();
  await toolbar.getByRole("button", { name: "Bulleted list" }).click();
  await expect(area).toHaveValue("- One\n- Two");
  await expect(area).toBeFocused();
  await area.selectText();
  await toolbar.getByRole("button", { name: "Numbered list" }).click();
  await expect(area).toHaveValue("1. One\n2. Two");
  await area.fill("Visit our site");
  await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(10, 14));
  await toolbar.getByRole("button", { name: "Link" }).click();
  await expect(area).toHaveValue("Visit our [site](https://)");
  expect(await area.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe("https://");
  await area.fill("Heading line");
  await toolbar.getByRole("button", { name: "Heading" }).click();
  await expect(area).toHaveValue("## Heading line");
  // Roving tabindex and arrow keys.
  await toolbar.getByRole("button", { name: "Heading" }).focus();
  await hm.keyboard.press("ArrowRight");
  await expect(toolbar.getByRole("button", { name: "Bold" })).toBeFocused();

  // Tabs: empty preview, keyboard switch, unsaved text, count.
  await area.fill("");
  await card.getByRole("tab", { name: "Preview" }).click();
  await expect(card.getByRole("tabpanel", { name: "Preview of public description" })).toContainText("Nothing to preview yet.");
  await card.getByRole("tab", { name: "Write" }).click();
  await area.fill(MD);
  await expect(card.getByTestId("description-count")).toContainText(`${MD.length} / 5,000`);
  await card.getByRole("tab", { name: "Write" }).focus();
  await hm.keyboard.press("ArrowRight");
  const preview = card.getByRole("tabpanel", { name: "Preview of public description" });
  await expect(card.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
  await expect(preview.getByRole("heading", { level: 3, name: "Duties" })).toBeVisible();
  await expect(preview.getByRole("listitem")).toHaveCount(2);
  await expect(preview.getByRole("link", { name: "https://example.org/apply" })).toHaveAttribute("rel", "nofollow noopener");
  await expect(preview.locator("script, img")).toHaveCount(0);
  await expectNoSeriousA11yIssues(hm, { include: ['[data-testid="online-applications"]'] });
  await hm.keyboard.press("ArrowLeft");
  await expect(card.getByRole("tab", { name: "Write" })).toHaveAttribute("aria-selected", "true");
  await card.getByText("Formatting help").click();
  await expect(card.getByText("Pictures, tables and HTML are not shown.")).toBeVisible();
  await expectNoSeriousA11yIssues(hm, { include: ['[data-testid="online-applications"]'] });

  // Save and reload: the Markdown is kept, and the dirty guard is quiet afterwards.
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByTestId("online-applications").getByLabel("Public description")).toHaveValue(MD);
  await context.close();

  // The public page: formatted, safe, one h1.
  for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const visitor = await browser.newContext({ viewport: size });
    const page = await visitor.newPage();
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.goto(`/jobs/${roleId}`);
    const body = page.getByTestId("job-description");
    await expect(body.getByRole("heading", { level: 3, name: "Duties" })).toBeVisible();
    await expect(body.getByRole("heading", { level: 3, name: "Big heading" })).toBeVisible();
    await expect(body.getByRole("listitem")).toHaveCount(2);
    await expect(body.getByRole("link", { name: "Email us" })).toHaveAttribute("href", "mailto:jobs@example.org");
    await expect(body.getByRole("link", { name: "https://example.org/apply" })).toHaveAttribute("rel", "nofollow noopener");
    await expect(body.getByRole("link")).toHaveCount(2);
    await expect(body.getByText("<script>window.__xss = 1</script>")).toBeVisible();
    await expect(body.locator("script, img, [onerror]")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(dialogs).toEqual([]);
    expect(await body.locator("em").evaluate((el) => getComputedStyle(el).fontStyle)).toBe("normal");
    await expectNoSeriousA11yIssues(page);
    await visitor.close();
  }

  // Old plain-text descriptions keep their lines.
  await pool.query(`UPDATE role SET public_description = $2 WHERE id = $1`, [roleId, "Line one\nLine two\n• Item A"]);
  const old = await browser.newPage();
  await old.goto(`/jobs/${roleId}`);
  await expect(old.getByTestId("job-description").locator("br")).toHaveCount(2);
  await expect(old.getByTestId("job-description")).toContainText("• Item A");
  await old.close();
  await pool.end();
});
