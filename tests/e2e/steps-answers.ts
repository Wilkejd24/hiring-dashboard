// The steps spec's later steps.

import { writeFile } from "node:fs/promises";
import { expect, type Page, type Browser, type Locator } from "@playwright/test";
import { openTab } from "./profile-tabs";
import { emailsTo } from "./outbox";

/** Ask again with storage blocked, the intro video, the assessments, and staff recording for a typed-in candidate. */
export async function checkAskAgainVideoAndAssessments({ hm, APPLICANT, card, browser, Q1, applicant, mine, expectPhoneFriendly, LOOM, VIDEO_NOTE, FIXTURES, RESULT_NAME, assessmentsCard, HM_NAME, roleId }: { hm: Page; APPLICANT: { name: string; email: string; }; card: Locator; browser: Browser; Q1: "Why does this role fit you?"; applicant: Page; mine: Locator; expectPhoneFriendly: (page: Page) => Promise<void>; LOOM: "https://www.loom.com/share/fernsby-intro"; VIDEO_NOTE: "Recorded in our garden"; FIXTURES: ".data/e2e-fixtures"; RESULT_NAME: "Fernsby strengths.pdf"; assessmentsCard: Locator; HM_NAME: "Stella Steps"; roleId: string }) {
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
}
