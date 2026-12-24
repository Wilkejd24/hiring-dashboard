import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 17.2: two to four candidates side by side. Every person here is made up. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "cora.compare@example.org";
const ROLE = "Compare Youth Director";
/** Set to a folder to also write the screenshots for the hiring manager. */
const SHOTS = process.env.COMPARE_SHOTS;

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

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const PEOPLE = [
  { name: "Juniper Ashdown", email: "juniper.ashdown@example.org", rating: "strong", answers: ["I grew up in youth ministry and want to give that back to the next group.", "Early June"] },
  { name: "Tobias Wrenfield", email: "tobias.wrenfield@example.org", rating: "maybe", answers: ["Your emphasis on families.", "In two months, after the school year ends at my current post."] },
  { name: "Marisol Quenby", email: "marisol.quenby@example.org", rating: null, answers: ["A friend on your worship team told me about it.", ""] },
];

test("tick two to four and compare them: side by side, one at a time on a phone", async ({ browser }) => {
  test.setTimeout(150_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, onboarding_level) VALUES ($1, 'Cora Compare', $2, true, 'hiring_manager', 'manage') ON CONFLICT (email) DO NOTHING`, [uuidv7(), HM_EMAIL]);

    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    const page = await context.newPage();
    await signIn(page, HM_EMAIL);
    await page.getByRole("button", { name: "+ New role" }).click();
    await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/setup$/);
    const roleId = page.url().match(/roles\/([0-9a-f-]{36})/)![1];
    await page.getByRole("button", { name: "Role menu" }).click();
    await page.getByRole("menuitem", { name: "Open role…" }).click();
    await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(page.getByTestId("role-status").first()).toHaveText("Open");
    for (const p of PEOPLE) {
      await page.goto(`/roles/${roleId}`);
      await page.getByRole("button", { name: "+ Add candidate" }).click();
      const dialog = page.getByTestId("add-candidate-dialog");
      await dialog.getByLabel("Name").fill(p.name);
      await dialog.getByLabel("Email address").fill(p.email);
      if (p === PEOPLE[0]) await dialog.getByLabel("Resume").setInputFiles({ name: "Juniper Ashdown resume.pdf", mimeType: "application/pdf", buffer: PDF });
      await dialog.getByRole("button", { name: "Add candidate" }).click();
      await expect(page.getByRole("heading", { name: p.name, level: 1 })).toBeVisible();
    }
    const ids: string[] = [];
    for (const p of PEOPLE) {
      const id = (await pool.query(`SELECT a.id FROM application a JOIN person p ON p.id = a.person_id WHERE p.email = $1`, [p.email])).rows[0].id as string;
      ids.push(id);
      await pool.query(`UPDATE application SET rating = $2 WHERE id = $1`, [id, p.rating]);
      await pool.query(`INSERT INTO application_form_answer (application_id, content) VALUES ($1, $2)`, [
        id,
        JSON.stringify([
          { questionId: "why", label: "Why do you want to serve here?", answer: p.answers[0] },
          { questionId: "start", label: "When could you start?", answer: p.answers[1] },
        ]),
      ]);
    }

    // Assessment results for two, and an interview that has happened with two scorecards.
    const by = (await pool.query(`SELECT id FROM "user" WHERE email = $1`, [HM_EMAIL])).rows[0].id as string;
    const panel = uuidv7();
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, onboarding_level) VALUES ($1, 'Piet Compare', 'piet.compare@example.org', true, 'interviewer', 'view') ON CONFLICT (email) DO NOTHING`, [panel]);
    const panelId = (await pool.query(`SELECT id FROM "user" WHERE email = 'piet.compare@example.org'`)).rows[0].id as string;
    const result = (id: string, assessment: string, fields: object) =>
      pool.query(`INSERT INTO assessment_result (id, application_id, assessment, fields, source, recorded_by, recorded_at) VALUES ($1, $2, $3, $4, 'staff', $5, now())`, [uuidv7(), id, assessment, JSON.stringify(fields), by]);
    await result(ids[0], "enneagram", { type: 2, wing: 3 });
    await result(ids[1], "working_genius", { geniuses: ["Galvanizing", "Enablement"], frustrations: ["Tenacity"] });
    const interview = uuidv7();
    await pool.query(
      `INSERT INTO interview (id, application_id, title, status, starts_at, length_minutes, place_kind, place, via, scheduled_by, scorecard_items)
       VALUES ($1, $2, 'Panel', 'scheduled', now() - interval '2 days', 60, 'in_person', '1 Example Street', 'ics', $3, ARRAY['Works with volunteers', 'Teaching'])`,
      [interview, ids[0], by],
    );
    for (const [userId, recommendation, rating, comment] of [[by, "yes", 3, "Clear and calm. Would like to hear them teach."], [panelId, "strong_yes", 4, "Volunteers will follow them."]] as const) {
      await pool.query(`INSERT INTO interview_interviewer (interview_id, user_id) VALUES ($1, $2)`, [interview, userId]);
      await pool.query(`INSERT INTO interview_scorecard (interview_id, user_id, application_id, recommendation, ratings, comment) VALUES ($1, $2, $3, $4, $5, $6)`, [
        interview,
        userId,
        ids[0],
        recommendation,
        JSON.stringify([{ item: "Works with volunteers", rating }, { item: "Teaching", rating: null }]),
        comment,
      ]);
    }

    await page.goto(`/roles/${roleId}`);
    await page.getByRole("button", { name: `Actions for ${PEOPLE[0].name}` }).click();
    await page.getByTestId("row-menu").getByRole("menuitem", { name: "Add note" }).click();
    const note = page.getByTestId("note-dialog");
    await note.getByRole("textbox").fill("Warm on the phone. Asked good questions about volunteers.");
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByTestId("saved-message")).toContainText("Note saved");

    // One ticked: Compare says how many it needs. Two to four: it opens the page, and the address holds only ids.
    const tick = (name: string) => page.getByRole("checkbox", { name: `Select ${name}` }).check();
    await tick(PEOPLE[0].name);
    await expect(page.getByTestId("selection-compare")).toBeDisabled();
    await tick(PEOPLE[1].name);
    await tick(PEOPLE[2].name);
    await page.getByTestId("selection-compare").click();
    await expect(page.getByTestId("compare")).toBeVisible();
    const url = new URL(page.url());
    expect(url.pathname).toBe(`/roles/${roleId}/compare`);
    expect([...url.searchParams.keys()]).toEqual(["ids"]);
    expect(url.searchParams.get("ids")!.split(",").sort()).toEqual([...ids].sort());
    await expect(page.getByTestId("compare-name")).toHaveCount(3);
    await expect(page.getByTestId("compare-answers")).toContainText("Why do you want to serve here?");
    await expect(page.getByTestId("compare-answers")).toContainText("No answer");
    await expect(page.getByTestId("compare-notes")).toContainText("Warm on the phone.");
    await expect(page.getByTestId("compare-assessments").getByTestId("assessment-tile")).toHaveCount(2);
    await expect(page.getByTestId("compare-scorecard")).toHaveCount(2);
    await expect(page.getByTestId("compare-scorecards")).toContainText("Volunteers will follow them.");
    await expect(page.getByTestId("compare-file")).toHaveText("Open Juniper Ashdown resume.pdf");
    await page.getByTestId("compare-file").click();
    await expect(page.getByRole("dialog")).toContainText("Juniper Ashdown");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    await expectNoSeriousA11yIssues(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/compare-1280.png`, fullPage: true, animations: "disabled" });

    // Phone: one candidate at a time, and switching keeps the question you were reading where it was.
    const phone = await browser.newContext({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOTS ? 2 : 1, storageState: await context.storageState() });
    const small = await phone.newPage();
    await small.goto(url.pathname + url.search);
    await expect(small.getByTestId("compare-tab")).toHaveCount(3);
    const answers = small.getByTestId("compare-answers");
    await expect(answers.getByTestId("compare-cell").filter({ visible: true })).toHaveCount(2);
    const question = answers.getByRole("heading", { name: "Why do you want to serve here?" });
    await question.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 220));
    const before = (await question.boundingBox())!.y;
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/compare-390.png`, animations: "disabled" });
    await small.getByTestId("compare-tab").nth(1).tap();
    await expect(small.getByTestId("compare-tab").nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(answers).toContainText("Your emphasis on families.");
    expect(Math.abs((await question.boundingBox())!.y - before)).toBeLessThanOrEqual(2);
    expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expectNoSeriousA11yIssues(small);
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/compare-390-second.png`, animations: "disabled" });
    await phone.close();
    await context.close();
  } finally {
    await pool.end();
  }
});
