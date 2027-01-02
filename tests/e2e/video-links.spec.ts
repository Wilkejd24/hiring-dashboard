import { mkdir, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { fillContact } from "./apply-contact";
import { expectNoSeriousA11yIssues } from "./axe";
import { openTab } from "./profile-tabs";
import { signInToRoles as signIn } from "./sign-in-by-link";

/**
 * Video links on the application: set up "Videos of you teaching" → apply on a phone with two links and one
 * mistake → read them on the candidate's page, in Review and on a committee member's link. Also takes the story's pictures.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM = { name: "Wilhelmina Example", email: "wilhelmina.example@example.org" };
const APPLICANT = { name: "Marigold Testerly", email: "marigold.testerly@example.org" };
const ROLE = "Teaching Pastor";
const ASK = "Videos of you teaching";
const FIRST = { url: "https://www.youtube.com/watch?v=example-sermon", note: "Sunday sermon, March 2026" };
const SECOND = "https://vimeo.com/000000000";
const SHOTS = "_bmad-output/initiative-hiring-dashboard/ux-application-videos-2027-01";
const FIXTURES = ".data/e2e-fixtures";

const picture = (name: string) => ({ path: `${SHOTS}/${name}.jpg`, type: "jpeg" as const, quality: 80, animations: "disabled" as const });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a role asks for videos; a phone applicant gives two links; staff read them on the candidate's page and in Review", async ({ browser }) => {
  test.setTimeout(300_000);
  await mkdir(SHOTS, { recursive: true });
  await mkdir(FIXTURES, { recursive: true });
  await writeFile(`${FIXTURES}/Testerly resume.pdf`, Buffer.from("%PDF-1.4\n% resume\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const first = await browser.newPage();
  await first.goto("/sign-in");
  await first.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await first.getByRole("button", { name: "Email me a code" }).click();
  await expect(first.getByRole("status")).toContainText(CONFIRMATION);
  await first.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), HM.name, HM.email],
  );

  // Role setup.
  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const hm = await staff.newPage();
  await signIn(hm, HM.email);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await hm.getByTestId("online-applications").getByLabel("Take applications online").check();
  await hm.getByTestId("online-applications").getByLabel("Public description").fill("Teach on Sundays.");
  const editor = hm.getByTestId("steps-editor");
  await editor.getByRole("button", { name: "+ Ask for videos" }).click();
  const row = editor.getByTestId("question-row");
  const ask = row.getByLabel("What to ask for, question 1");
  await expect(ask).toHaveValue("Links to videos of you");
  await expect(row.getByLabel("How many at most")).toHaveValue("3");
  await ask.fill(ASK);
  await row.getByLabel("Help text for question 1").fill("A sermon or a class you led.");
  await row.getByLabel("Required").check();
  await expectNoSeriousA11yIssues(hm, { include: ['[data-testid="steps-editor"]'] });
  await editor.screenshot(picture("built-setup"));
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByTestId("steps-editor").getByLabel("What to ask for, question 1")).toHaveValue(ASK);

  // The applicant, on a phone, working the buttons by keyboard.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const applicant = await phone.newPage();
  const elsewhere: string[] = [];
  for (const context of [phone, staff]) context.on("request", (r) => void (/youtube|vimeo/.test(new URL(r.url()).hostname) && elsewhere.push(r.url())));
  await applicant.goto(`/jobs/${roleId}/apply`);
  await fillContact(applicant, APPLICANT.name, APPLICANT.email);
  await applicant.getByLabel("Resume").setInputFiles(`${FIXTURES}/Testerly resume.pdf`);
  const question = applicant.getByTestId("video-question");
  const rows = question.getByTestId("video-row");
  await expect(rows).toHaveCount(1);
  await rows.nth(0).getByLabel("Link to video 1").fill(FIRST.url);
  await rows.nth(0).getByLabel("What is this?").fill(FIRST.note);
  await question.getByRole("button", { name: "+ Add another video" }).press("Enter");
  await expect(rows.nth(1).getByLabel("Link to video 2")).toBeFocused();
  await applicant.keyboard.type("http://vimeo.com/000000000");
  const submit = applicant.getByRole("button", { name: "Submit application" });
  await submit.click();
  const summary = applicant.getByTestId("error-summary");
  await expect(summary).toBeFocused();
  await expect(summary.getByRole("link")).toHaveText(["Use a link that starts with https://."]);
  await expect(rows.nth(1)).toContainText("Use a link that starts with https://.");
  await expect(rows.nth(0)).not.toContainText("Use a link");
  await summary.getByRole("link").click();
  await expect(rows.nth(1).getByLabel("Link to video 2")).toBeFocused();
  await expectNoSeriousA11yIssues(applicant, { include: ['[data-testid="apply-form"]'] });
  await applicant.getByTestId("apply-questions").screenshot(picture("built-apply-phone"));

  // A third row comes and goes; what was typed stays, also after a failed send and at 320px.
  await question.getByRole("button", { name: "+ Add another video" }).click();
  await expect(question.getByRole("button", { name: "+ Add another video" })).toHaveCount(0);
  await question.getByRole("button", { name: "Remove video 3" }).click();
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByLabel("Link to video 2").fill(SECOND);
  await applicant.route("**/apply/send", (route) => route.abort());
  await submit.click();
  await expect(applicant.getByTestId("apply-error")).toBeVisible();
  await applicant.unroute("**/apply/send");
  await applicant.setViewportSize({ width: 320, height: 700 });
  expect(await sideways(applicant)).toBeLessThanOrEqual(0);
  await expect(rows.nth(0).getByLabel("Link to video 1")).toHaveValue(FIRST.url);
  await expect(rows.nth(0).getByLabel("What is this?")).toHaveValue(FIRST.note);
  await expect(rows.nth(1).getByLabel("Link to video 2")).toHaveValue(SECOND);

  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const desktop = await desk.newPage();
  await desktop.goto(`/jobs/${roleId}/apply`);
  const wide = desktop.getByTestId("video-question");
  await wide.getByLabel("Link to video 1").fill(FIRST.url);
  await wide.getByLabel("What is this?").fill(FIRST.note);
  await desktop.getByTestId("apply-questions").screenshot(picture("built-apply-desktop"));
  await desk.close();

  await submit.click();
  await expect(applicant.getByTestId("apply-thanks")).toContainText("Thanks — check your email.");

  // Review, then the candidate's page: a list of plain links.
  const expectLinks = async (list: ReturnType<Page["getByTestId"]>) => {
    await expect(list.getByRole("link")).toHaveText([`${FIRST.note} (opens in a new tab)`, "Video 2 (opens in a new tab)"]);
    await expect(list).toContainText("YouTube");
    await expect(list).toContainText("Vimeo");
    await expect(list.getByRole("link").first()).toHaveAttribute("href", FIRST.url);
    await expect(list.getByRole("link").first()).toHaveAttribute("rel", "noopener noreferrer");
    await expect(list.getByRole("link").first()).toHaveAttribute("target", "_blank");
  };
  await hm.goto(`/roles/${roleId}/review`);
  const review = hm.getByTestId("review");
  await expectLinks(review.getByTestId("video-answers"));
  await hm.screenshot(picture("built-review"));
  await hm.goto(`/roles/${roleId}`);
  await hm.getByRole("link", { name: APPLICANT.name }).click();
  await openTab(hm, "Application");
  const answers = hm.getByTestId("application-answers");
  await expectLinks(answers.getByTestId("video-answers"));
  await answers.screenshot(picture("built-candidate"));
  await hm.emulateMedia({ colorScheme: "dark" });
  await expectNoSeriousA11yIssues(hm, { include: ['[data-testid="application-answers"]'] });
  await answers.screenshot(picture("built-candidate-dark"));
  await expect(hm.locator("iframe, video")).toHaveCount(0);
  await hm.emulateMedia({ colorScheme: "light" });

  // A committee member opens a review link on a phone and finds the same links.
  await hm.goto(`/roles/${roleId}/committee`);
  await hm.getByTestId("share-links-card").getByRole("button", { name: "New committee link" }).click();
  const dialog = hm.getByTestId("share-link-dialog");
  await dialog.getByLabel("Label").fill("Personnel committee");
  await dialog.getByLabel(APPLICANT.name).check();
  await dialog.getByRole("button", { name: "Create link" }).click();
  await expect(dialog.getByTestId("share-address")).toHaveValue(/\/r#/);
  const address = await dialog.getByTestId("share-address").inputValue();
  const committee = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  committee.on("request", (r) => void (/youtube|vimeo/.test(new URL(r.url()).hostname) && elsewhere.push(r.url())));
  const reviewer = await committee.newPage();
  await reviewer.goto(address);
  await reviewer.getByLabel("Your name").fill("Ruth Elder");
  await reviewer.getByRole("button", { name: "Continue" }).click();
  await reviewer.getByTestId("review-candidate").filter({ hasText: APPLICANT.name }).click();
  const videos = reviewer.getByTestId("review-videos");
  await expect(videos).toContainText(ASK);
  await expectLinks(videos.getByTestId("video-answers"));
  await expectNoSeriousA11yIssues(reviewer, { include: ['[data-testid="review-videos"]'] });
  expect(await sideways(reviewer)).toBeLessThanOrEqual(0);
  await reviewer.screenshot({ ...picture("built-reviewer-phone"), fullPage: true });
  await expect(reviewer.locator("iframe, video")).toHaveCount(0);
  expect(elsewhere).toEqual([]);

  await pool.end();
});
