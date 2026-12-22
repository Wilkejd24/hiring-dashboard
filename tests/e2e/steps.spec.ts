import { fillContact } from "./apply-contact";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_SERVER_LOG } from "../../playwright.config";
import { openTab } from "./profile-tabs";

/**
 * Story 4.3 (E04-UJ-3, E04-UJ-4): set up steps → apply → send → answer on /my at 360px → the profile shows the answers.
 * Story 4.4: an Enneagram result on the form shows on the profile; the intro video and assessments steps are answered on /my at
 * 360px; the hiring manager records and corrects a DISC result.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "stella.steps@example.org";
const HM_NAME = "Stella Steps";
const APPLICANT = { name: "Ignatius Fernsby", email: "ignatius.fernsby@example.org" };
const ROLE = "Family Pastor";
const RESUME_NAME = "Fernsby resume.pdf";
const FIXTURES = ".data/e2e-fixtures";
const Q1 = "Why does this role fit you?";
const Q2 = "Favourite hymn";
const FORM_Q = "Which campus would you serve at?";
const ANSWER_1 = "I have led family ministry for six years.\nIt is my calling.";
const ANSWER_2 = "Be Thou My Vision";
const LOOM = "https://www.loom.com/share/fernsby-intro";
const VIDEO_NOTE = "Recorded in our garden";
const RESULT_NAME = "Fernsby strengths.pdf";

type Captured = { to: string; subject: string; text: string };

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

/** E04-REQ-14: no horizontal scroll, and every visible control at least 44px tall. */
async function expectPhoneFriendly(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main a[href], main button, main input, main select, main textarea, header a[href]")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 1 && box.height > 0 && style.visibility !== "hidden" && !el.closest("[aria-hidden=true]") && (el as HTMLInputElement).type !== "hidden";
      })
      .filter((el) => el.getBoundingClientRect().height < 44)
      .map((el) => `${el.tagName} ${el.getAttribute("name") ?? el.textContent?.trim()} ${el.getBoundingClientRect().height}`),
  );
  expect(small).toEqual([]);
}

test("the hiring manager sets up a questionnaire; a phone applicant applies, gets it, answers it on /my; the profile shows the answers", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // The first link request creates the admin only while there are no users.
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, 'hiring_manager', true) ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), HM_NAME, HM_EMAIL],
  );

  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  // Story 21: the Application step (2) holds online applications and the form questions; Candidate steps is step 4.
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  const online = hm.getByTestId("online-applications");
  await online.getByLabel("Take applications online").check();
  await online.getByLabel("Public description").fill("Care for our families.");
  const formEditor = hm.getByTestId("steps-editor");
  await formEditor.getByRole("button", { name: "+ Add form question" }).click();
  const formList = formEditor.getByRole("list", { name: "Form questions in order" });
  await formList.getByLabel("Question 1", { exact: true }).fill(FORM_Q);
  await formList.getByLabel("Required").check();
  await expect(formEditor.getByTestId("steps-version-banner")).toContainText("setup version 2");
  // Save and continue saves the description and the question, then opens step 3 (Stages).
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByTestId("listing-status")).toContainText("Listed on the public jobs page");
  await expect(hm.getByRole("list", { name: "Form questions in order" }).getByLabel("Question 1", { exact: true })).toHaveValue(FORM_Q);

  // E04-REQ-22..24: a questionnaire with two questions, an intro video step, an assessments step.
  await hm.goto(`/roles/${roleId}/setup?step=4`);
  const editor = hm.getByTestId("steps-editor");
  await editor.getByRole("button", { name: "+ Intro video" }).click();
  await editor.getByRole("button", { name: "+ Questionnaire" }).click();
  await editor.getByRole("button", { name: "+ Assessments" }).click();
  const cards = editor.getByTestId("step-card");
  await expect(cards).toHaveCount(3);
  // Reorder: the questionnaire first.
  await editor.getByRole("button", { name: "Move Questionnaire up" }).click();
  await expect(cards.first()).toContainText("Questionnaire");
  const qCard = cards.first();
  await qCard.getByLabel("Title").fill("About you");
  await qCard.getByLabel("Instructions").fill("A few questions before we talk.");
  await qCard.getByLabel("Question 1", { exact: true }).fill(Q1);
  await qCard.getByTestId("question-row").first().getByLabel("Required").check();
  await qCard.getByRole("button", { name: "+ Add question" }).click();
  await qCard.getByLabel("Question 2", { exact: true }).fill(Q2);
  await qCard.getByTestId("question-row").nth(1).getByLabel("Long answer").uncheck();
  await expect(editor.getByTestId("steps-version-banner")).toContainText("setup version 3");
  await editor.getByRole("button", { name: "Save steps" }).click();
  await expect(editor.getByTestId("steps-status")).toHaveText("Saved as setup version 3.");
  await hm.reload();
  await expect(hm.getByTestId("steps-editor").getByTestId("step-card").first().getByLabel("Title")).toHaveValue("About you");
  // The stage editor's next save keeps the steps and the form question.
  await hm.goto(`/roles/${roleId}/setup?step=3`);
  await hm.getByRole("button", { name: "+ Add stage" }).click();
  await hm.getByRole("button", { name: "Save stages" }).click();
  await expect(hm.getByTestId("setup-version")).toContainText("Setup version 4");
  await hm.goto(`/roles/${roleId}/setup?step=4`);
  await expect(hm.getByTestId("steps-editor").getByTestId("step-card")).toHaveCount(3);
  await hm.goto(`/roles/${roleId}/setup?step=2`);
  await expect(hm.getByRole("list", { name: "Form questions in order" }).getByLabel("Question 1", { exact: true })).toHaveValue(FORM_Q);

  // The applicant, on a 360px phone.
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const applicant = await phone.newPage();
  await applicant.goto(`/jobs/${roleId}`);
  // Story 15.1 (hiring manager, 2026-12-16): no steps information on the posting or the application page.
  await expect(applicant.getByTestId("role-step")).toHaveCount(0);
  await expect(applicant.getByText("See all steps")).toHaveCount(0);
  await applicant.getByRole("link", { name: "Apply for this job" }).first().click();
  await expect(applicant).toHaveURL(new RegExp(`/jobs/${roleId}/apply$`));
  await expect(applicant.getByTestId("role-step")).toHaveCount(0);
  const submit = applicant.getByRole("button", { name: "Submit application" });
  await expectPhoneFriendly(applicant);

  await mkdir(FIXTURES, { recursive: true });
  await writeFile(`${FIXTURES}/${RESUME_NAME}`, Buffer.from("%PDF-1.4\n% resume\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));
  await fillContact(applicant, APPLICANT.name, APPLICANT.email);
  await applicant.getByLabel("Resume").setInputFiles(`${FIXTURES}/${RESUME_NAME}`);
  // E04-REQ-25, 34: the five optional assessments; Enneagram 4 wing 5, the rest left blank.
  const formAssessments = applicant.getByTestId("apply-assessments");
  await expect(formAssessments.getByTestId("assessment-name")).toHaveText(["Enneagram", "DISC", "Working Genius", "CliftonStrengths", "Other"]);
  const enneagram = formAssessments.getByTestId("assessment-enneagram");
  await enneagram.locator("summary").click();
  await enneagram.getByText("4", { exact: true }).click();
  await enneagram.getByText("4w5", { exact: true }).click();
  await expect(enneagram.getByRole("radio", { name: "4w5" })).toBeChecked();
  await expect(enneagram.getByTestId("assessment-summary")).toHaveText("Type 4, wing 5");
  await expectPhoneFriendly(applicant);
  // E04-REQ-24: the required form question.
  await submit.click();
  await expect(applicant.getByTestId("form-question").getByText("Answer this question.")).toBeVisible();
  await expectPhoneFriendly(applicant);
  await applicant.getByLabel(FORM_Q).fill("North campus");
  const beforeAck = (await emailsTo(APPLICANT.email)).length;
  await submit.click();
  await expect(applicant.getByTestId("apply-thanks")).toContainText("Thanks — check your email.");
  // Hiring manager, 2026-12-16: the acknowledgment shows no steps or process; nothing is ready to do yet.
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length, { timeout: 60_000 }).toBeGreaterThan(beforeAck);
  const ack = (await emailsTo(APPLICANT.email)).at(-1)!;
  expect(ack.subject).toBe(`We received your application for ${ROLE}`);
  expect(ack.text).not.toContain("About you");
  expect(ack.text).not.toContain("What happens next");
  expect(ack.text).not.toContain("something for you to do");
  expect(ack.text).toMatch(/\/my\/open\/[A-Za-z0-9_-]+/);

  // The candidate list shows the steps; the profile shows the form answer and the steps, Not sent.
  await hm.goto(`/roles/${roleId}`);
  await expect(hm.getByTestId("step-count").first()).toHaveText("0 of 3 done");
  await hm.getByRole("link", { name: APPLICANT.name }).click();
  await openTab(hm, "Application");
  const card = hm.getByTestId("steps-card");
  await expect(hm.getByTestId("form-answers")).toContainText(FORM_Q);
  await expect(hm.getByTestId("form-answers")).toContainText("North campus");
  await expect(card.getByTestId("step-state")).toHaveText(["Not sent", "Not sent", "Not sent"]);
  // Story 4.4: the form's Enneagram result is on the profile.
  const assessmentsCard = hm.getByTestId("assessments-card");
  await expect(assessmentsCard.getByTestId("assessment-row").first()).toContainText("Enneagram");
  await expect(assessmentsCard.getByTestId("assessment-row").first()).toContainText("4 wing 5");
  await expect(assessmentsCard.getByTestId("assessment-row").first()).toContainText("From the application form");

  // E04-REQ-28: Send the questionnaire: an email with a personal link.
  const before = (await emailsTo(APPLICANT.email)).length;
  await card.getByTestId("step-row").first().getByRole("button", { name: "Send" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Sent to Ignatius.");
  await expect(card.getByTestId("step-state").first()).toHaveText("To do");
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("sent the step “About you”");
  await openTab(hm, "Application");
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length).toBeGreaterThan(before);
  const email = (await emailsTo(APPLICANT.email)).at(-1)!;
  expect(email.subject).toBe("A next step for your application");
  expect(email.text).toContain("About you");
  const link = email.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  const token = link.split("/").at(-1)!;

  // E04-REQ-29, 30: answer on /my at 360px; a reload keeps what was typed.
  await applicant.goto(link);
  await expect(applicant).toHaveURL(/\/my$/);
  // E07-REQ-111: "You applied <date>" under the title. Hiring manager, 2026-12-16: no hiring process and no
  // steps not sent yet; only "Things to do".
  await expect(applicant.getByTestId("applicant-submitted")).toHaveText(/^You applied [A-Z][a-z]{2} \d{1,2}/);
  await expect(applicant.getByTestId("applicant-process")).toHaveCount(0);
  await expect(applicant.getByText("Personnel committee")).toHaveCount(0);
  await expect(applicant.getByRole("heading", { name: "Things to do" })).toBeVisible();
  const mine = applicant.getByTestId("applicant-step");
  await expect(mine.nth(0).getByTestId("applicant-step-state")).toHaveText("To do");
  await expect(mine).toHaveCount(1); // the intro video and assessments aren't sent yet, so they don't show
  await expectPhoneFriendly(applicant);
  await applicant.getByLabel(Q2).fill(ANSWER_2);
  await applicant.reload();
  await expect(applicant.getByLabel(Q2)).toHaveValue(ANSWER_2);
  await applicant.getByRole("button", { name: "Send answers" }).click();
  await expect(applicant.getByTestId("questionnaire-form").getByText("Answer this question.")).toBeVisible();
  await expectPhoneFriendly(applicant);
  await applicant.getByLabel(Q1).fill(ANSWER_1);
  await applicant.getByRole("button", { name: "Send answers" }).click();
  await expect(mine.nth(0).getByTestId("applicant-step-state")).toHaveText("Sent");
  await expect(mine.nth(0).getByTestId("applicant-step-answers")).toContainText("Be Thou My Vision");
  await expect(applicant.getByTestId("questionnaire-form")).toHaveCount(0);
  await expectPhoneFriendly(applicant);
  // The draft is gone once sent.
  expect(await applicant.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hd-step-draft:")))).toEqual([]);

  // OKR-3: the profile shows the answers, no file or email involved.
  await hm.reload();
  await expect(card.getByTestId("step-state").first()).toHaveText("Completed");
  const answers = card.getByTestId("step-answers");
  await expect(answers).toContainText(Q1);
  await expect(answers).toContainText("I have led family ministry for six years.");
  await expect(answers).toContainText(ANSWER_2);
  await expect(card.getByTestId("step-row").first().getByRole("button", { name: "Ask again" })).toBeVisible();
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("Ignatius sent “About you”");
  await hm.goto(`/roles/${roleId}`);
  await expect(hm.getByTestId("step-count").first()).toHaveText("1 of 3 done");

  // Drafts never outlive the link on a shared device: /my/forget (→ /my/expired) removes every one.
  await applicant.evaluate(() => localStorage.setItem("hd-step-draft:someone:else", JSON.stringify({ savedAt: Date.now(), answers: { q: "private" } })));
  await applicant.goto("/my/forget");
  await expect(applicant).toHaveURL(/\/my\/expired$/);
  await expect.poll(() => applicant.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hd-step-draft:")))).toEqual([]);

  // E04-REQ-32 and storage blocked: Ask again, then answer on a device whose localStorage throws; the form still sends.
  await hm.getByRole("link", { name: APPLICANT.name }).click();
  await openTab(hm, "Application");
  const beforeAsk = (await emailsTo(APPLICANT.email)).length;
  await card.getByTestId("step-row").first().getByRole("button", { name: "Ask again" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Asked Ignatius again.");
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length).toBeGreaterThan(beforeAsk);
  const againLink = (await emailsTo(APPLICANT.email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  const blocked = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await blocked.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage blocked");
      },
    });
  });
  const blockedPage = await blocked.newPage();
  await blockedPage.goto(againLink);
  await expect(blockedPage).toHaveURL(/\/my$/);
  await blockedPage.getByLabel(Q1).fill("Still called to family ministry.");
  await blockedPage.getByRole("button", { name: "Send answers" }).click();
  await expect(blockedPage.getByTestId("applicant-step").first().getByTestId("applicant-step-state")).toHaveText("Sent");
  await blocked.close();
  await hm.reload();
  await expect(card.getByTestId("step-answers")).toContainText("Still called to family ministry.");
  await expect(card.getByTestId("earlier-answers")).toContainText("Earlier answers (1)");

  // Story 4.4, E04-REQ-33: send the intro video step; the applicant answers it on /my at 360px.
  const videoRow = card.getByTestId("step-row").nth(1);
  const beforeVideo = (await emailsTo(APPLICANT.email)).length;
  await videoRow.getByRole("button", { name: "Send" }).click();
  await expect(videoRow.getByTestId("step-state")).toHaveText("To do");
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length).toBeGreaterThan(beforeVideo);
  const videoLink = (await emailsTo(APPLICANT.email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  await applicant.goto(videoLink);
  await expect(applicant).toHaveURL(/\/my$/);
  await expect(mine.nth(1).getByTestId("applicant-step-state")).toHaveText("To do");
  const videoForm = applicant.getByTestId("video-form");
  await videoForm.getByLabel("Link to your video").fill("http://www.loom.com/share/fernsby-intro");
  await videoForm.getByRole("button", { name: "Send video link" }).click();
  await expect(videoForm.getByText("Use a link that starts with https://.")).toBeVisible();
  await expectPhoneFriendly(applicant);
  await videoForm.getByLabel("Link to your video").fill(LOOM);
  await videoForm.getByLabel("Note (optional)").fill(VIDEO_NOTE);
  await videoForm.getByRole("button", { name: "Send video link" }).click();
  await expect(mine.nth(1).getByTestId("applicant-step-state")).toHaveText("Sent");
  await expect(mine.nth(1).getByTestId("applicant-step-answers")).toContainText(LOOM);
  await expectPhoneFriendly(applicant);
  // OKR-3: the profile shows the link (new tab, nothing embedded) and the note.
  await hm.reload();
  await expect(videoRow.getByTestId("step-state")).toHaveText("Completed");
  const shownLink = videoRow.getByTestId("video-link");
  await expect(shownLink).toHaveAttribute("href", LOOM);
  await expect(shownLink).toHaveAttribute("target", "_blank");
  await expect(shownLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(videoRow).toContainText(VIDEO_NOTE);
  await expect(hm.locator("main iframe, main video, main embed, main object")).toHaveCount(0);

  // Story 4.4, E04-REQ-34: send the assessments step; the applicant records CliftonStrengths top 5 and a PDF at 360px.
  const assessRow = card.getByTestId("step-row").nth(2);
  const beforeAssess = (await emailsTo(APPLICANT.email)).length;
  await assessRow.getByRole("button", { name: "Send" }).click();
  await expect(assessRow.getByTestId("step-state")).toHaveText("To do");
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length).toBeGreaterThan(beforeAssess);
  const assessLink = (await emailsTo(APPLICANT.email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  await applicant.goto(assessLink);
  await expect(mine.nth(2).getByTestId("applicant-step-state")).toHaveText("To do");
  const assessForm = applicant.getByTestId("assessments-form");
  const clifton = assessForm.getByTestId("assessment-clifton_strengths");
  await clifton.locator("summary").click();
  const top5 = ["Achiever", "Learner", "Strategic", "Relator", "Input"];
  for (const [i, theme] of top5.entries()) await clifton.getByLabel(`Theme ${i + 1}`, { exact: true }).selectOption(theme);
  await writeFile(`${FIXTURES}/${RESULT_NAME}`, Buffer.from("%PDF-1.4\n% strengths\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));
  await clifton.getByLabel("Result file (optional)").setInputFiles(`${FIXTURES}/${RESULT_NAME}`);
  await expectPhoneFriendly(applicant);
  await assessForm.getByRole("button", { name: "Send assessments" }).click();
  await expect(mine.nth(2).getByTestId("applicant-step-state")).toHaveText("Sent");
  await expect(mine.nth(2).getByTestId("applicant-step-answers")).toContainText("Achiever, Learner, Strategic, Relator, Input");
  await expectPhoneFriendly(applicant);
  // OKR-3: the profile shows the results and the file, no email attachment involved.
  await hm.reload();
  await expect(assessRow.getByTestId("step-state")).toHaveText("Completed");
  const cliftonRow = assessmentsCard.getByTestId("assessment-row").filter({ hasText: "CliftonStrengths" });
  await expect(cliftonRow).toContainText("Achiever, Learner, Strategic, Relator, Input");
  await expect(cliftonRow).toContainText("From the assessments step");
  await expect(cliftonRow.getByRole("button", { name: `Download ${RESULT_NAME}` })).toBeVisible();
  await expect(hm.getByTestId("documents-card")).toContainText(RESULT_NAME);

  // The Overview's Assessments card: a tile per result, read for the eye, with the report one click away.
  await openTab(hm, "Overview");
  const overviewAssessments = hm.getByTestId("overview-assessments");
  const enneagramTile = overviewAssessments.locator('[data-assessment="enneagram"]');
  await expect(enneagramTile.getByTestId("assessment-headline")).toHaveText("4 · Individualist");
  await expect(enneagramTile).toContainText("4w5");
  await enneagramTile.getByText("What's this?").click();
  await expect(enneagramTile.getByTestId("assessment-whats-this")).toContainText("nine types");
  const cliftonTile = overviewAssessments.locator('[data-assessment="clifton_strengths"]');
  await expect(cliftonTile.getByTestId("clifton-theme")).toHaveCount(5);
  await expect(cliftonTile.getByTestId("clifton-theme").first()).toContainText("Achiever");
  await expect(cliftonTile.getByTestId("clifton-theme").first()).toContainText("Executing");
  await cliftonTile.getByRole("button", { name: "View report" }).click();
  await expect(hm.getByTestId("document-viewer")).toBeVisible();
  await hm.keyboard.press("Escape");
  await openTab(hm, "Application");

  // E04-REQ-35: the hiring manager records DISC D / I, then corrects it to I / S (the first kept under Earlier).
  await assessmentsCard.getByRole("button", { name: "Record result" }).click();
  const dialog = hm.getByTestId("assessment-dialog");
  await dialog.getByLabel("Assessment").selectOption("disc");
  await expect(dialog.getByLabel("Notes (optional)")).toBeVisible(); // staff keep Notes; applicants don't see it
  const discStyle = (group: string, style: string) => dialog.getByRole("group", { name: group }).getByText(style, { exact: true });
  await discStyle("Primary style", "D").click();
  await discStyle("Secondary style", "I").click();
  await dialog.getByRole("button", { name: "Record result" }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Recorded Ignatius's DISC result.");
  const discRow = assessmentsCard.getByTestId("assessment-row").filter({ hasText: "DISC" });
  await expect(discRow.getByTestId("assessment-current")).toContainText("D / I");
  await discRow.getByRole("button", { name: "Correct" }).click();
  await expect(dialog.getByRole("group", { name: "Primary style" }).getByRole("radio", { name: "D (Dominance)" })).toBeChecked();
  await discStyle("Primary style", "I").click();
  await discStyle("Secondary style", "S").click();
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(discRow.getByTestId("assessment-current")).toContainText("I / S");
  await expect(discRow.getByTestId("assessment-current")).toContainText(`Recorded by ${HM_NAME}`);
  await expect(discRow.getByTestId("assessment-earlier")).toContainText("Earlier (1)");
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("recorded an assessment result: DISC");
  await hm.goto(`/roles/${roleId}`);
  await expect(hm.getByTestId("step-count").first()).toHaveText("3 of 3 done");

  // Staff record a candidate they typed in: answers (one required left blank) with the file, and a video link.
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Orla Penhallow");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm).toHaveURL(/\/applications\/[0-9a-f-]+/);
  await openTab(hm, "Application");
  await card.getByRole("button", { name: /^Add answers/ }).click();
  const staffStep = hm.getByTestId("staff-step-dialog");
  await staffStep.getByRole("textbox").nth(1).fill("Sent to us on paper.");
  await expect(staffStep.getByTestId("blank-required")).toBeVisible();
  await staffStep.getByLabel("Completed questionnaire (PDF or Word)").setInputFiles(`${FIXTURES}/${RESULT_NAME}`);
  await staffStep.getByRole("button", { name: "Save" }).click();
  const qRow = card.getByTestId("step-row").first();
  await expect(qRow.getByTestId("step-state")).toHaveText("Completed");
  await expect(qRow.getByTestId("added-by")).toContainText(`Added by ${HM_NAME}`);
  await expect(qRow.getByRole("button", { name: `Download ${RESULT_NAME}` })).toBeVisible();
  await qRow.getByRole("button", { name: /^Correct/ }).click();
  await staffStep.getByRole("textbox").nth(1).fill("Corrected from the paper.");
  await staffStep.getByRole("button", { name: "Save" }).click();
  await expect(qRow.getByTestId("step-answers")).toContainText("Corrected from the paper.");
  await card.getByRole("button", { name: /^Add video/ }).click();
  await staffStep.getByLabel("Video link").fill("https://youtu.be/orla");
  await staffStep.getByRole("button", { name: "Save" }).click();
  await expect(card.getByTestId("video-link")).toHaveText("https://youtu.be/orla");

  // E04-REQ-40: the server logged nothing about the applicant or their answers.
  const log = await readFile(E2E_SERVER_LOG, "utf8").catch(() => "");
  for (const secret of [APPLICANT.email, "Fernsby", token, "Be Thou My Vision", "six years", LOOM, VIDEO_NOTE, "Achiever"]) expect(log).not.toContain(secret);

  await phone.close();
  await hmContext.close();
  await pool.end();
});
