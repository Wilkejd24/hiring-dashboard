// The interviews spec's booking steps.

import { readFile, writeFile } from "node:fs/promises";
import { expect, type Page, type Locator } from "@playwright/test";
import { E2E_GOOGLE_FAKE_FILE } from "../../playwright.config";
import { wallToUtc } from "../../data/hiring/slots";
import { expectNoSeriousA11yIssues } from "./axe";
import { openTab } from "./profile-tabs";
import { emailsTo, allEmails, type Captured } from "./outbox";

/** Booking through the fake Google: suggestions, a busy time and the event made. */
export async function bookOnGoogle({ hm, FAKE_OWNER, churchDayIn, gusUrl, dialog, PAT_EMAIL, PAT_NAME, expectDialogAccessible, HM_NAME, readFake, HM_EMAIL }: { hm: Page; FAKE_OWNER: "calendar.fake@example.org"; churchDayIn: (days: number) => string; gusUrl: string; dialog: Locator; PAT_EMAIL: "pia.panel.e2e@example.org"; PAT_NAME: "Pia Panelist"; expectDialogAccessible: (page: Page) => Promise<void>; HM_NAME: "Iris Scheduler"; readFake: () => Promise<{ calls: { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> | null; }[]; events: Record<string, unknown>; }>; HM_EMAIL: "iris.scheduler@example.org" }) {
  // ---- Connected through the fake Google.
  await hm.goto("/settings/calendar");
  await hm.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(hm.getByTestId("calendar-status")).toContainText(`Connected as ${FAKE_OWNER}`);
  const day = churchDayIn(5);
  const busyStart = wallToUtc(day, 11 * 60)!;
  const state = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...state, busy: [{ start: busyStart.toISOString(), end: new Date(busyStart.getTime() + 3600_000).toISOString() }] }));

  // Settings > Calendar: no interview-type editor any more.
  await hm.goto("/settings/calendar");
  await expect(hm.getByTestId("interview-types")).toHaveCount(0);
  await expectNoSeriousA11yIssues(hm);

  await hm.goto(gusUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await expect(dialog.getByTestId("interview-type-picker").getByRole("radio", { name: "Video" })).toBeChecked();
  await expect(dialog.getByTestId("interview-length-picker").getByRole("radio", { name: "60 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Video link")).toHaveCount(0); // connected: Video is a Google Meet link
  await expect(dialog.getByTestId("calendar-checked-note")).toHaveText("Times shown are when Iris is free.");
  // E15-REQ-03: a colleague whose calendar can't be read is named, and no times are suggested.
  const before = JSON.parse(await readFile(E2E_GOOGLE_FAKE_FILE, "utf8"));
  await writeFile(E2E_GOOGLE_FAKE_FILE, JSON.stringify({ ...before, calendars: { [PAT_EMAIL]: { unreadable: true } } }));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  await dialog.getByRole("checkbox", { name: PAT_NAME }).check();
  await expect(dialog.getByTestId("calendar-unreadable")).toContainText(`Couldn't read ${PAT_NAME}'s calendar`);
  await expect(dialog.getByTestId("slot")).toHaveCount(0);
  await expectDialogAccessible(hm);
  await dialog.getByRole("checkbox", { name: PAT_NAME }).uncheck();
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeDisabled();
  await expect(dialog.getByText("Time (Central Time)")).toBeVisible();
  // E14-REQ-12: suggestions, at most 3 a day until "Show more".
  const suggestions = dialog.getByTestId("suggested-times");
  await expect(suggestions).toBeVisible();
  const firstDay = suggestions.getByTestId("slot-day").first();
  await expect(firstDay.getByTestId("slot")).toHaveCount(3);
  await firstDay.getByRole("button", { name: "Show more" }).click();
  expect(await firstDay.getByTestId("slot").count()).toBeGreaterThan(3);
  await expectDialogAccessible(hm);

  // E14-REQ-13: another time that overlaps a busy block warns, and Book still works.
  await dialog.getByTestId("pick-another-time").click();
  await dialog.getByLabel("Date").fill(day);
  await dialog.getByLabel("Start time").fill("11:00");
  await expect(dialog.getByTestId("busy-warning")).toHaveText("You're busy then.");
  await dialog.getByLabel("Start time").fill("14:00");
  await expect(dialog.getByTestId("busy-warning")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to suggestions" }).click();
  await firstDay.getByTestId("slot").first().click();
  await expect(dialog.getByTestId("chosen-time")).toContainText("Central Time");
  await dialog.getByRole("button", { name: "Book interview" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("interviews-card")).toContainText("Google Calendar");
  await expect(hm.getByTestId("interviews-card").getByRole("link", { name: "Google Meet link" })).toHaveAttribute("href", /^https:\/\/meet\.google\.com\//);

  // The event Google was asked to make: sendUpdates=all, no staff email from the app, no token anywhere.
  const fake = await readFake();
  const insert = fake.calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
  expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
  const eventBody = JSON.stringify(insert.body);
  expect(eventBody).not.toContain("/my/open/");
  expect(eventBody).toContain("gus.google.e2e@example.org");
  expect(eventBody).not.toContain(HM_EMAIL);
  await expect.poll(async () => (await emailsTo("gus.google.e2e@example.org")).length).toBe(1);
  const gusMail = (await emailsTo("gus.google.e2e@example.org"))[0];
  expect(gusMail.attachments).toBeUndefined();
  expect(gusMail.text).toContain(`You'll also get a calendar invite from ${FAKE_OWNER}.`);
  expect(gusMail.text).not.toContain("/my/open/");
  expect((await emailsTo(PAT_EMAIL)).filter((m) => m.subject.startsWith("Interview:"))).toHaveLength(1);
  return { firstDay };
}

/** Booking with no calendar connected: the files each person gets. */
export async function bookByEmail({ hm, noraUrl, HM_NAME, PAT_NAME, churchDayIn, expectDialogAccessible, HM_EMAIL, PAT_EMAIL }: { hm: Page; noraUrl: string; HM_NAME: "Iris Scheduler"; PAT_NAME: "Pia Panelist"; churchDayIn: (days: number) => string; expectDialogAccessible: (page: Page) => Promise<void>; HM_EMAIL: "iris.scheduler@example.org"; PAT_EMAIL: "pia.panel.e2e@example.org" }) {
  // ---- Not connected: the .ics fallback works fully without a Google connection (E14-REQ-16).
  await hm.goto(noraUrl);
  await hm.getByRole("button", { name: "Schedule interview" }).click();
  const dialog = hm.getByTestId("schedule-interview-dialog");
  await expect(dialog.getByTestId("schedule-not-connected")).toContainText("Google Calendar isn't connected");
  await expect(dialog.getByLabel("Title")).toHaveValue(/\S/);
  // Three fixed types and three lengths, as segmented buttons; Video is the default at 60 minutes.
  const typePicker = dialog.getByTestId("interview-type-picker");
  await expect(typePicker.getByRole("radio")).toHaveText(["Phone", "Video", "In person"]);
  await expect(typePicker.getByRole("radio", { name: "Video" })).toBeChecked();
  const lengthPicker = dialog.getByTestId("interview-length-picker");
  await expect(lengthPicker.getByRole("radio")).toHaveText(["30 minutes", "60 minutes", "90 minutes"]);
  await expect(lengthPicker.getByRole("radio", { name: "60 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Video link")).toBeVisible();
  await typePicker.getByRole("radio", { name: "Phone" }).click();
  await expect(dialog.getByLabel("Phone details")).toHaveCount(0);
  await expect(dialog.getByLabel("Video link")).toHaveCount(0);
  await lengthPicker.getByRole("radio", { name: "90 minutes" }).click();
  await typePicker.getByRole("radio", { name: "In person" }).click();
  await expect(lengthPicker.getByRole("radio", { name: "90 minutes" })).toBeChecked();
  await expect(dialog.getByLabel("Address", { exact: true })).toHaveValue(/13400 Bell Road/);
  // E14-REQ-11: the scheduler is checked and can't be removed; other staff can be added.
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: HM_NAME })).toBeDisabled();
  await expect(dialog.getByTestId("calendar-checked-note")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: PAT_NAME }).check();
  await dialog.getByLabel("Date").fill(churchDayIn(4));
  await dialog.getByLabel("Start time").fill("10:15");
  await dialog.getByLabel("Note to Nora (optional)").fill("Please bring a sample set list.");
  await expectDialogAccessible(hm);
  await dialog.getByRole("button", { name: "Send email invites" }).click();
  await expect(dialog).toBeHidden();
  await openTab(hm, "Overview");
  const card = hm.getByTestId("interviews-card");
  await expect(card).toContainText("Email invite");
  await expect(card.getByTestId("interview-status")).toHaveText("Scheduled");
  await expect(card).toContainText(`With ${HM_NAME}, ${PAT_NAME}`);
  await expect(card).toContainText(/C[SD]T/);

  // Candidate, scheduler and the staff interviewer each get their own file; nobody sees another's address.
  // Only this spec's people (other specs share the capture file and may leave calendar files in it).
  const ours = (m: Captured) => [HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"].includes(m.to);
  await expect.poll(async () => (await allEmails()).filter((m) => m.attachments?.length && ours(m)).length).toBe(3);
  const withFiles = (await allEmails()).filter((m) => m.attachments?.length && ours(m));
  expect(withFiles.map((m) => m.to).sort()).toEqual([HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"].sort());
  const everyone = [HM_EMAIL, PAT_EMAIL, "nora.notconnected.e2e@example.org"];
  for (const mail of withFiles) {
    const file = mail.attachments![0];
    expect(file).toMatchObject({ filename: "invite.ics", contentType: "text/calendar; method=REQUEST; charset=UTF-8" });
    expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
    expect(file.content).toContain(`mailto:${mail.to}`);
    for (const other of everyone.filter((a) => a !== mail.to)) expect(file.content).not.toContain(other);
    expect(file.content).not.toContain("/my/open/");
    expect(mail.text).not.toContain("/my/open/");
  }
  const noraMail = withFiles.find((m) => m.to === "nora.notconnected.e2e@example.org")!;
  expect(noraMail.subject).toBe("Your interview is booked");
  expect(noraMail.replyTo).toBe(HM_EMAIL);
  // Messages shows the candidate's email as Sent, with no Retry.
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("Your interview is booked");
  await expect(hm.getByRole("button", { name: /Try again|Send again/ })).toHaveCount(0);
  return { dialog };
}
