import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * UX assessments redesign (2026-12-16): the assessment cards on the apply form
 * at 1280 and 390 wide. Pickers only offer what the server accepts (adjacent
 * wings, a secondary DISC style different from the primary, at most two
 * Working Genius picks per group and none in two groups, each CliftonStrengths
 * theme once), the card says "Added" with a summary, axe finds nothing serious,
 * and a submission stores the same fields as before.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "assess.ui.manager@example.org";
const APPLICANT_EMAIL = "assess.ui.applicant@example.org";
const FIXTURES = ".data/e2e-fixtures";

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
}

async function noSideways(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("assessment cards: pickers, Added summaries, axe at 1280 and 390, and the stored result", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, 'hiring_manager', true) ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), "Ada Assessor", HM_EMAIL],
  );

  // A listed role, set up through the app.
  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill("Assessment Cards Role");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await card.getByLabel("Take applications online").check();
  await card.getByLabel("Public description").fill("A made-up role for the assessment cards check.");
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hmContext.close();

  for (const [size, options] of [
    ["laptop", { viewport: { width: 1280, height: 900 } }],
    ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ] as const) {
    const context = await browser.newContext(options);
    // A file named placeholder.pdf can't be read, as Safari sees an iCloud Drive placeholder.
    await context.addInitScript(() => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function (this: Blob) {
        if (this instanceof File && this.name === "placeholder.pdf") return Promise.reject(new DOMException("not readable", "NotReadableError"));
        return read.call(this);
      };
    });
    const page = await context.newPage();
    await page.goto(`/jobs/${roleId}`);
    const section = page.getByTestId("apply-assessments");
    await expect(section.getByTestId("assessment-name")).toHaveText(["Enneagram", "DISC", "Working Genius", "CliftonStrengths", "Other"]);
    await expect(section.getByTestId("assessment-summary").first()).toHaveText("Nine personality types, often with a wing.");
    // Hiring manager, 2026-12-16: applicants see no Notes field on any assessment.
    for (const key of ["enneagram", "disc", "working_genius", "clifton_strengths", "other"]) await section.getByTestId(`assessment-${key}`).locator("summary").click();
    await expect(section.getByLabel("Notes (optional)")).toHaveCount(0);
    for (const key of ["enneagram", "disc", "working_genius", "clifton_strengths", "other"]) await section.getByTestId(`assessment-${key}`).locator("summary").click();

    // Enneagram: only the two adjacent wings, plus None.
    const enneagram = section.getByTestId("assessment-enneagram");
    await enneagram.locator("summary").click();
    await expect(enneagram.getByText("Choose your type first. A wing is one of the two types next to it.")).toBeVisible();
    await enneagram.getByRole("group", { name: "Type" }).getByText("9", { exact: true }).click();
    await expect(enneagram.getByRole("group", { name: /Wing/ }).getByRole("radio")).toHaveCount(3);
    await expect(enneagram.getByRole("radio", { name: "9w8" })).toBeAttached();
    await expect(enneagram.getByRole("radio", { name: "9w1" })).toBeAttached();
    await enneagram.getByText("9w1", { exact: true }).click();
    await expect(enneagram.getByTestId("assessment-summary")).toHaveText("Type 9, wing 1");
    await expect(enneagram.locator("summary")).toContainText("Added");

    // DISC: the secondary waits for the primary and can't repeat it.
    const disc = section.getByTestId("assessment-disc");
    await disc.locator("summary").click();
    const secondary = disc.getByRole("group", { name: /Secondary style/ });
    await expect(secondary.getByRole("radio", { name: "S (Steadiness)" })).toBeDisabled();
    await disc.getByRole("group", { name: "Primary style" }).getByText("S", { exact: true }).click();
    await expect(secondary.getByRole("radio", { name: "S (Steadiness)" })).toBeDisabled();
    await secondary.getByText("C", { exact: true }).click();
    await expect(disc.getByTestId("assessment-summary")).toHaveText("S / C");
    // Clear takes a picked style back out (the old select had an empty option).
    await disc.getByRole("button", { name: "Clear DISC" }).click();
    await expect(disc.getByRole("group", { name: "Primary style" }).getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(disc.locator("summary")).not.toContainText("Added");
    await disc.getByRole("group", { name: "Primary style" }).getByText("S", { exact: true }).click();
    await secondary.getByText("C", { exact: true }).click();

    // Working Genius: two per group, none in two groups.
    const wg = section.getByTestId("assessment-working_genius");
    await wg.locator("summary").click();
    const geniuses = wg.getByRole("group", { name: "Working geniuses" });
    await geniuses.getByText("Wonder", { exact: true }).click();
    await geniuses.getByText("Tenacity", { exact: true }).click();
    await expect(geniuses.getByRole("checkbox", { name: "Invention" })).toBeDisabled();
    await expect(geniuses).toContainText("2 of 2 chosen");
    const competencies = wg.getByRole("group", { name: "Working competencies" });
    await expect(competencies.getByRole("checkbox", { name: /^Wonder \(already one of your working geniuses\)$/ })).toBeDisabled();
    await geniuses.getByText("Tenacity", { exact: true }).click();
    await expect(geniuses.getByRole("checkbox", { name: "Invention" })).toBeEnabled();
    await geniuses.getByText("Tenacity", { exact: true }).click();
    await expect(wg.getByTestId("assessment-summary")).toHaveText("Geniuses: Wonder, Tenacity");

    // CliftonStrengths: a chosen theme leaves the other rows.
    const clifton = section.getByTestId("assessment-clifton_strengths");
    await clifton.locator("summary").click();
    await clifton.getByLabel("Theme 1", { exact: true }).selectOption("Strategic");
    await expect(clifton.getByLabel("Theme 2", { exact: true }).locator("option", { hasText: /^Strategic$/ })).toHaveCount(0);

    await noSideways(page);
    await expectNoSeriousA11yIssues(page);

    if (size === "phone") {
      // A real submission stores the same shapes as before.
      await page.getByLabel("Full name").fill("Rowan Sample");
      await page.getByLabel("Email address").fill(APPLICANT_EMAIL);
      await page.getByLabel("Resume").setInputFiles(`${FIXTURES}/assess-ui-resume.pdf`);
      await page.getByRole("button", { name: "Submit application" }).click();
      await expect(page.getByTestId("apply-thanks")).toBeVisible();
      const rows = await pool.query(
        `SELECT r.assessment, r.fields FROM assessment_result r JOIN application a ON a.id = r.application_id WHERE a.role_id = $1 ORDER BY r.assessment`,
        [roleId],
      );
      const byKey = Object.fromEntries(rows.rows.map((r: { assessment: string; fields: unknown }) => [r.assessment, r.fields]));
      expect(byKey.enneagram).toEqual({ type: 9, wing: 1 });
      expect(byKey.disc).toEqual({ primary: "S", secondary: "C" });
      expect(byKey.working_genius).toEqual({ geniuses: ["Wonder", "Tenacity"] });
      expect(byKey.clifton_strengths).toEqual({ themes: ["Strategic"] });
    } else {
      // A refused submit: a gap in the themes is the server's call, and its card shows the message, open.
      await mkdir(FIXTURES, { recursive: true });
      await writeFile(`${FIXTURES}/assess-ui-resume.pdf`, Buffer.from("%PDF-1.4\n% resume\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));
      await page.getByLabel("Full name").fill("Gap Sample");
      await page.getByLabel("Email address").fill("assess.ui.gap@example.org");
      // A file this device can't read: a message next to it, nothing sent, what was typed is kept.
      await writeFile(`${FIXTURES}/placeholder.pdf`, Buffer.from("%PDF-1.4\n%%EOF\n"));
      await page.getByLabel("Resume").setInputFiles(`${FIXTURES}/placeholder.pdf`);
      await page.getByRole("button", { name: "Submit application" }).click();
      await expect(page.getByText(/We couldn't open this file\. If it's in iCloud Drive/).first()).toBeVisible();
      await expect(page.getByLabel("Full name")).toHaveValue("Gap Sample");
      await expect(page.getByLabel("Resume")).toHaveAttribute("aria-invalid", "true");
      await page.getByLabel("Resume").setInputFiles(`${FIXTURES}/assess-ui-resume.pdf`);
      await clifton.getByLabel("Theme 3", { exact: true }).selectOption("Learner");
      await page.getByRole("button", { name: "Submit application" }).click();
      await expect(clifton.getByText("Fill in the themes in order, without gaps.")).toBeVisible();
      await expect(clifton).toHaveAttribute("open", "");
      await expectNoSeriousA11yIssues(page);
    }
    await context.close();
  }
  await pool.end();
});
