// The interview-pick spec's later steps.

import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { expectNoSeriousA11yIssues } from "./axe";
import { openTab } from "./profile-tabs";
import { emailsTo } from "./outbox";
import { churchDayIn, openCandidate } from "./interview-pick-setup";

/** Only these times, none that work, new times, times passed, and Google failing at the pick. */
export async function checkOnlyTheseTimes({ hm, hanUrl, dialog, browser, pool, finUrl }: { hm: Page; hanUrl: string; dialog: Locator; browser: Browser; pool: Pool; finUrl: string }) {
  // ---- Only these times for Han: two typed times; the candidate sees exactly those, then says none work.
  await hm.goto(hanUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("mode-pick").click();
  await dialog.getByTestId("offer-mode-slots").check();
  await expect(dialog.getByTestId("offer-times")).toBeDisabled();
  for (const [n, time] of [[3, "11:00"], [4, "14:30"]] as const) {
    await dialog.getByLabel("Add a time: date").fill(churchDayIn(n));
    await dialog.getByLabel("Start time").fill(time);
    await dialog.getByTestId("offer-add-time").click();
  }
  await expect(dialog.getByTestId("offer-chosen")).toContainText("2 chosen");
  await expectNoSeriousA11yIssues(hm, { include: ["[data-testid=schedule-interview-dialog]"] });
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).length).toBe(1);
  const hanMail = (await emailsTo("han.handpicked.e2e@example.org"))[0];
  expect(hanMail.text).toContain("Central Time");
  expect(hanMail.text).toMatch(/\n- .*(11:00 AM|14:30|2:30 PM)/);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("offered-details")).toContainText(/11:00 AM/);

  const han = await openCandidate(browser, "han.handpicked.e2e@example.org", 1280);
  const hanPicker = han.getByTestId("pick-time");
  await expect(hanPicker.getByTestId("pick-day")).toHaveCount(2);
  await expectNoSeriousA11yIssues(han);
  await hanPicker.getByTestId("none-work").click();
  await hanPicker.getByLabel("Tell us what would work (optional)").fill("Evenings after 6 work best.");
  await hanPicker.getByTestId("none-send").click();
  await expect(hanPicker.getByTestId("none-sent")).toBeVisible();
  await han.context().close();

  // Today: none of the times work, with other times offered from the row; the card shows the note.
  await hm.goto("/today");
  const row = hm.getByTestId("today-row").filter({ hasText: "Han Handpicked" });
  await expect(row).toContainText("None of the times work for Han Handpicked");
  await expect(row.getByTestId("today-action")).toHaveText("Offer other times");
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("none-work-note")).toContainText("Evenings after 6 work best.");

  // ---- Offer new times; withdraw (the candidate is told, no calendar file).
  await hm.getByTestId("offer-new-times").click();
  const again = hm.getByTestId("offer-again-dialog");
  await expect(again.getByTestId("mode-pick")).toHaveCount(0);
  await again.getByTestId("offer-mode-slots").check();
  await again.getByLabel("Add a time: date").fill(churchDayIn(6));
  await again.getByLabel("Start time").fill("11:00");
  await again.getByTestId("offer-add-time").click();
  await again.getByLabel("Add a time: date").fill(churchDayIn(7));
  await again.getByLabel("Start time").fill("11:00");
  await again.getByTestId("offer-add-time").click();
  await again.getByTestId("offer-times").click();
  await expect(again).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).length).toBe(2);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("none-work-note")).toHaveCount(0);
  // All times passed: the card says so and keeps both actions.
  await pool.query(`UPDATE interview_slot SET starts_at = now() - interval '2 days' - (random() * interval '1 hour') WHERE interview_id IN (SELECT i.id FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Han Handpicked')`);
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("all-offered-passed")).toHaveText("All offered times have passed");
  await expect(hm.getByTestId("offer-new-times")).toBeVisible();
  await hm.getByTestId("cancel-offer").click();
  await hm.getByTestId("cancel-offer-dialog").getByLabel("Note to Han (optional)").fill("We found another time with you by phone.");
  await hm.getByTestId("cancel-offer-confirm").click();
  await expect(hm.getByTestId("cancel-offer-dialog")).toBeHidden();
  await expect.poll(async () => (await emailsTo("han.handpicked.e2e@example.org")).at(-1)?.subject).toBe("Your interview times are withdrawn");
  const withdrawn = (await emailsTo("han.handpicked.e2e@example.org")).at(-1)!;
  expect(withdrawn.attachments).toBeUndefined();
  expect(withdrawn.text).toContain("We found another time with you by phone.");
  await hm.goto(hanUrl);
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card").getByTestId("interview-status")).toHaveText("Cancelled");

  // ---- Google fails at the pick (a 503 on the insert): booked by email invite, the card says Email invite.
  await hm.goto(finUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByTestId("mode-pick").click();
  await dialog.getByTestId("offer-mode-slots").check();
  for (const [n, time] of [[3, "11:00"], [4, "11:00"]] as const) {
    await dialog.getByLabel("Add a time: date").fill(churchDayIn(n));
    await dialog.getByLabel("Start time").fill(time);
    await dialog.getByTestId("offer-add-time").click();
  }
  await dialog.getByTestId("offer-times").click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await emailsTo("gcal-fail.fin.e2e@example.org")).length).toBe(1);
  const fin = await openCandidate(browser, "gcal-fail.fin.e2e@example.org", 390);
  await fin.getByTestId("pick-time-chip").first().click();
  await fin.getByTestId("pick-day").nth(1).click();
  await fin.getByTestId("pick-time-chip").first().click();
  await fin.getByTestId("pick-confirm-button").click();
  await expect(fin.getByTestId("pick-requested")).toBeVisible();
  await fin.context().close();
  await hm.goto(finUrl);
  await openTab(hm, "Overview");
  await hm.getByTestId("confirm-request").click();
  await expect.poll(async () => (await pool.query(`SELECT via, fallback_at IS NOT NULL AS fallback FROM interview i JOIN application a ON a.id = i.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Fin Fallback'`)).rows[0]).toEqual({ via: "ics", fallback: true });
  await expect.poll(async () => (await emailsTo("gcal-fail.fin.e2e@example.org")).filter((m) => m.attachments?.length).length).toBe(1);
  await hm.goto("/today");
  await expect(hm.getByTestId("today-row").filter({ hasText: "Fin Fallback" })).toContainText("booked by email invite: Google didn’t respond");
}
