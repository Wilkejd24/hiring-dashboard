// The onboarding spec's steps on the welcome page.

import { expect, type Page, type Browser, type Locator } from "@playwright/test";
import { emailsTo } from "./outbox";

/** Good to know, Send welcome, and the new hire's page and calendar file on a phone. */
export async function checkWelcomePage({ hm, person, section, editor, email, browser }: { hm: Page; person: string; section: Locator; editor: Locator; email: "wanda.welcome.e2e@example.org"; browser: Browser }) {
  // Story 20.1: Good to know, in Settings, and "See their page" before anything is sent.
  await hm.goto("/settings/onboarding/good-to-know");
  const know = hm.getByTestId("good-to-know");
  await know.getByRole("button", { name: "Add a question" }).click();
  await know.getByLabel("Question 1").fill("Where to park and which door");
  await know.getByLabel("Answer 1").fill("The east lot, by the east entrance.");
  await know.getByRole("button", { name: "Save Good to know" }).click();
  await expect(hm.getByText("Good to know saved")).toBeVisible();
  await hm.goto(person);
  await section.getByRole("link", { name: "See Wanda's page" }).click();
  await expect(hm.getByTestId("preview-banner")).toContainText("hasn't been sent yet");
  await expect(hm.getByTestId("welcome-heading")).toHaveText("Welcome, Wanda!");
  await expect(hm.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await expect(hm.getByRole("button", { name: "Add to my calendar" })).toBeDisabled();
  await expect(hm.locator('a[href^="/my/"]')).toHaveCount(0);
  await hm.getByRole("link", { name: "Back to onboarding" }).click();
  await expect(editor.getByTestId("welcome-sent")).toContainText("Not sent yet");

  // E08-REQ-34: Send welcome emails the private link.
  const before = (await emailsTo(email)).length;
  // The starter handbook task has nothing to read: the dialog names it, and a file is attached on the hire's own task.
  const handbook = section.getByTestId("onboarding-task").filter({ hasText: "Staff handbook acknowledged" });
  await expect(handbook.getByTestId("onboarding-needs-file")).toHaveText("Needs a file");
  await section.getByRole("button", { name: "Send welcome", exact: true }).click();
  const send = hm.locator("[data-testid=welcome-send-dialog][open]");
  await expect(send.getByTestId("welcome-send-warning")).toContainText("“Staff handbook acknowledged” has nothing to read yet");
  await expect(send.getByRole("button", { name: "Send welcome" })).toBeEnabled();
  await send.getByRole("button", { name: "Cancel" }).click();
  await handbook.getByRole("button", { name: /^More for/ }).click();
  await hm.getByRole("menuitem", { name: "Edit" }).click();
  const taskDialog = hm.locator("[data-testid=onboarding-task-dialog][open]");
  await taskDialog.locator("#task-file-input").setInputFiles({ name: "Handbook.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 made-up handbook") });
  await expect(taskDialog.getByTestId("onboarding-task-file")).toContainText("Handbook.pdf");
  await taskDialog.getByRole("button", { name: "Save" }).click();
  await expect(hm.locator("[data-testid=onboarding-task-dialog][open]")).toHaveCount(0);
  await expect(handbook.getByTestId("onboarding-needs-file")).toHaveCount(0);
  await section.getByRole("button", { name: "Send welcome", exact: true }).click();
  await expect(send.getByTestId("welcome-send-confirm")).toBeVisible();
  await expect(send.getByTestId("welcome-send-warning")).toHaveCount(0);
  await hm.locator("[data-testid=welcome-send-dialog][open]").getByRole("button", { name: "Send welcome" }).click();
  await expect(editor.getByTestId("welcome-sent")).toContainText("Sent");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}/)![0];

  // E08-REQ-36, 39: the new hire's phone shows the welcome page without sideways scrolling.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await phone.newPage();
  const response = await page.goto(link);
  expect(response?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByTestId("welcome-heading")).toHaveText("Welcome, Wanda!");
  await expect(page.getByTestId("welcome-countdown")).toHaveText(/days to go$/);
  await expect(page.getByTestId("welcome-note")).toContainText("We're so glad it's you.");
  await expect(page.getByTestId("welcome-role")).toHaveText("Onboarding role D");
  await expect(page.getByTestId("welcome-arrival")).toHaveText("8:30 AM");
  await expect(page.getByTestId("welcome-place")).toHaveText("Fellowship hall, north door");
  await expect(page.getByTestId("welcome-contact")).toContainText("Olive Onboard");
  await expect(page.getByTestId("welcome-bring")).toContainText("A photo ID");
  await expect(page.getByTestId("welcome-schedule-item")).toContainText("9:00 AMCoffee and a tour");
  await page.getByTestId("welcome-know-item").getByText("Where to park and which door").click();
  await expect(page.getByTestId("welcome-know-item")).toContainText("The east lot");
  // Story 8.6: the new hire's own tasks link to their screens.
  await page.getByTestId("welcome-see-all").click();
  await expect(page.getByTestId("welcome-task-link").first()).toBeVisible();
  await expect(page.getByTestId("welcome-task-link").first()).toHaveAttribute("href", /\/my\/welcome-tasks\/[0-9a-f-]{36}$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Story 20.1: the first day as a calendar file.
  const download = page.waitForEvent("download");
  await page.getByTestId("welcome-calendar").click();
  expect((await download).suggestedFilename()).toBe("first-day.ics");

  // Story 20.1: from the next task's button to all done.
  await page.getByTestId("welcome-next-start").click();
  for (let guard = 0; guard < 2; guard++) {
    await expect(page.getByTestId("welcome-task-title")).toBeVisible();
    if ((await page.getByTestId("acknowledge-form").count()) > 0) {
      await page.getByTestId("acknowledge-check").check();
      await page.getByTestId("acknowledge-submit").click();
      await expect(page.getByTestId("task-done")).toBeVisible();
    } else {
      await page.getByTestId("d-address-line1").fill("1 Test Street");
      await page.getByTestId("d-address-city").fill("Testville");
      await page.getByTestId("d-address-region").fill("TS");
      await page.getByTestId("d-address-postalCode").fill("00000");
      await page.getByTestId("d-emergency-name").fill("Test Contact");
      await page.getByTestId("d-emergency-relationship").fill("Friend");
      await page.getByTestId("d-emergency-phone").fill("555 010 4242");
      await page.getByTestId("details-submit").click();
      await expect(page.getByTestId("task-done")).toBeVisible();
    }
    await page.getByTestId("task-back").click();
    if (guard === 0) await page.getByTestId("welcome-next-start").click();
  }
  await expect(page.getByTestId("welcome-all-done")).toContainText("All done. Thank you, Wanda!");
  await expect(page.getByTestId("welcome-progress")).toHaveText("2 of 2 done");
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  return { page, phone, link };
}
