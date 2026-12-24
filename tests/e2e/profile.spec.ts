import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab, showAllSections } from "./profile-tabs";
import { recordHireDialog } from "./hired-dialog";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
// Its own hiring manager, so roles.spec.ts can count its hiring manager's events.
const HM_EMAIL = "paula.manager@example.org";
const HM_NAME = "Paula Manager";
const CHAD_EMAIL = "chad.interviewer@example.org";
const CHAD_NAME = "Chad Interviewer";
const ROLE = "Profile Worship Leader";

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

/** Opens the reason dialog from the Move menu (or Reopen…), checks the reason is required, and saves. */
async function move(page: Page, item: { menu?: string; reopen?: boolean; forward?: boolean }, reason: string, verb: string) {
  if (item.menu === "Record hire…") {
    // Story 8.1: Record hire has its own dialog (start date, close this role).
    const hired = await recordHireDialog(page, { reason });
    await expect(hired).toBeHidden();
    return;
  }
  if (item.reopen) {
    await page.getByRole("button", { name: "Reopen…" }).click();
  } else {
    await page.getByRole("button", { name: "Move ▾" }).click();
    await page.getByRole("menuitem", { name: item.menu!, exact: true }).click();
  }
  const dialog = page.getByTestId("move-dialog");
  const button = dialog.getByRole("button", { name: verb, exact: true });
  // E07-REQ-56, 57: a move to a later stage may go without a reason; every other move still needs one.
  if (!item.forward) {
    await expect(button).toBeDisabled();
    await dialog.getByLabel("Reason").fill("   ");
    await expect(button).toBeDisabled();
  }
  await dialog.getByLabel("Reason").fill(reason);
  await button.click();
  await expect(dialog).toBeHidden();
}

const history = (page: Page) => page.getByTestId("history-entry");

test("interviewer notes; hiring manager rates, sorts, moves, declines, reopens and hires; history shows who and when", async ({ browser }) => {
  test.setTimeout(240_000);

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // The first link request creates the admin only while there are no users (see roles.spec.ts).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect
    .poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount)
    .toBe(1);
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, CHAD_EMAIL, CHAD_NAME, "interviewer");

  // The hiring manager opens a role and adds Dana and Eli.
  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  const danaUrl = await addCandidate(hm, "Dana Reyes");
  await hm.goto(roleUrl);
  const eliUrl = await addCandidate(hm, "Eli Brooks");

  // E02-REQ-21, 43, E02-UX-59, 102: Chad writes and edits his note; he sees a read-only rating and no Move.
  const chadContext = await browser.newContext();
  const chad = await chadContext.newPage();
  await signIn(chad, CHAD_EMAIL);
  await chad.goto(danaUrl);
  await expect(chad.getByRole("heading", { name: "Dana Reyes", level: 1 })).toBeVisible();
  await expect(chad.getByTestId("rating-readonly")).toContainText("No rating");
  await expect(chad.getByTestId("rating-select")).toHaveCount(0);
  await expect(chad.getByRole("button", { name: "Move ▾" })).toHaveCount(0);
  // E07-REQ-10, 12: the header's Note opens a composer dialog that saves through the note action.
  await chad.getByRole("button", { name: "Note", exact: true }).click();
  const save = chad.getByRole("button", { name: "Save note" });
  await expect(save).toBeDisabled();
  await chad.getByPlaceholder("Write a note for the team…").fill("Warm, clear");
  await save.click();
  await expect(chad.getByTestId("saved-message")).toHaveText("Note saved");
  await expect(chad.getByTestId("note-dialog")).not.toBeVisible();
  const chadNote = chad.getByTestId("note").filter({ hasText: "Warm, clear" });
  await expect(chadNote.getByTestId("note-author")).toHaveText("You");
  // E07-REQ-35, 36: the note is the first row of Activity, once; no change row repeats it.
  await openTab(chad, "Activity");
  await expect(chad.getByTestId("activity-list").locator("li").first()).toContainText("Warm, clear");
  await expect(chad.getByTestId("note")).toHaveCount(1);
  await expect(history(chad).filter({ hasText: "wrote a note" })).toHaveCount(0);
  await openTab(chad, "Overview");
  await chadNote.getByRole("button", { name: "Edit" }).click();
  await chad.getByLabel("Edit your note").fill("Warm, clear, asked good questions\nabout family ministry");
  await chad.getByTestId("note").getByRole("button", { name: "Save", exact: true }).click();
  await expect(chad.getByTestId("note-body")).toHaveText("Warm, clear, asked good questions\nabout family ministry");
  await expect(chad.getByTestId("note-edited")).toBeVisible();
  await openTab(chad, "Activity");
  await expect(chad.getByTestId("note-edited")).toBeVisible();
  await expect(history(chad).filter({ hasText: "edited a note" })).toHaveCount(0);
  await openTab(chad, "Overview");

  // E02-UX-56: cancelling the note dialog with unsaved text asks first.
  await chad.getByRole("button", { name: "Note", exact: true }).click();
  await chad.getByPlaceholder("Write a note for the team…").fill("Half a thought");
  let asked = "";
  chad.once("dialog", (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await chad.getByTestId("note-dialog").getByRole("button", { name: "Cancel" }).click();
  expect(asked).toBe("Discard your unsaved note?");
  await expect(chad.getByTestId("note-dialog")).toBeVisible();
  chad.once("dialog", (d) => void d.accept());
  await chad.getByTestId("note-dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(chad.getByTestId("note-dialog")).not.toBeVisible();

  // E02-REQ-22, 24: the hiring manager reads Chad's note (no Edit on it) and adds one of their own.
  await hm.goto(danaUrl);
  const hmView = hm.getByTestId("note").filter({ hasText: "Warm, clear" });
  await expect(hmView.getByTestId("note-author")).toHaveText(CHAD_NAME);
  await expect(hmView.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await hm.getByRole("button", { name: "Note", exact: true }).click();
  await hm.getByPlaceholder("Write a note for the team…").fill("Strong first interview.");
  await hm.getByRole("button", { name: "Save note" }).click();
  await expect(hm.getByTestId("note")).toHaveCount(2);
  await expect(hm.getByTestId("note").first()).toContainText("Strong first interview.");
  await expect(hm.getByTestId("note").getByRole("button", { name: "Edit" })).toHaveCount(1);

  // E07-REQ-20, 21, 25: three tabs, Overview first; the pick stays in the address and survives a reload; Activity counts entries.
  await hm.goto(danaUrl);
  await expect(hm.getByRole("tab")).toHaveText([/^Overview$/, /^Application$/, /^Activity · \d+$/]);
  await expect(hm.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(hm.getByTestId("notes-card")).toBeVisible();
  // E07-REQ-27, 28, 115: an Applied candidate shows no Writeup or Committee; the strip marks stage 1 of 6.
  await expect(hm.getByTestId("writeup-card")).toHaveCount(0);
  await expect(hm.getByTestId("committee-card")).toHaveCount(0);
  await expect(hm.getByTestId("stage-strip").locator('[aria-current="step"]')).toContainText("Applied");
  await expect(hm.getByTestId("stage-strip").getByRole("listitem")).toHaveCount(6);
  // E07-REQ-31: Show all sections shows them (in this browser, until turned off again).
  await showAllSections(hm);
  await expect(hm.getByTestId("writeup-card")).toBeVisible();
  await expect(hm.getByTestId("committee-card")).toBeVisible();
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitemcheckbox", { name: "Show all sections" }).click();
  await expect(hm.getByTestId("writeup-card")).toHaveCount(0);
  await openTab(hm, "Application");
  await expect(hm).toHaveURL(/tab=application/);
  await hm.reload();
  await expect(hm.getByRole("tab", { name: "Application" })).toHaveAttribute("aria-selected", "true");
  await expect(hm.getByTestId("details-card")).toBeVisible();
  await hm.goBack();
  await expect(hm.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

  // E07-REQ-10, 13, 17, 18: three actions and ⋯ More; open=note opens the composer; a phone gets a fixed bottom bar.
  await expect(hm.getByTestId("profile-actions").getByRole("button")).toHaveText(["Move ▾", "Note"]);
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await expect(hm.getByRole("menuitem", { name: "Edit details" })).toBeVisible();
  await hm.keyboard.press("Escape");
  await expect(hm.getByTestId("more-menu")).toHaveCount(0);
  await chad.getByRole("button", { name: "More", exact: true }).click();
  await expect(chad.getByRole("menuitem")).toHaveCount(0);
  await chad.keyboard.press("Escape");
  await hm.goto(`${danaUrl}?open=note`);
  await expect(hm.getByTestId("note-dialog")).toBeVisible();
  await expect(hm).toHaveURL(danaUrl);
  await hm.keyboard.press("Escape");
  await expect(hm.getByTestId("note-dialog")).not.toBeVisible();
  // E07-REQ-17: ?open=move opens the Move menu on load.
  await hm.goto(`${danaUrl}?open=move`);
  await expect(hm.getByRole("menu", { name: "Move" })).toBeVisible();
  await hm.keyboard.press("Escape");
  await hm.setViewportSize({ width: 390, height: 844 });
  // Story 10.5: on a phone the stepper shows only the current stage's label.
  await expect(hm.getByTestId("stage-strip").locator('[aria-current="step"]')).toContainText("Applied");
  const noteBox = await hm.getByRole("button", { name: "Note", exact: true }).boundingBox();
  expect(noteBox!.height).toBeGreaterThanOrEqual(44);
  expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(844);
  await hm.mouse.wheel(0, 1500);
  const after = await hm.getByRole("button", { name: "Note", exact: true }).boundingBox();
  expect(after!.y).toBe(noteBox!.y);
  // Story 10.5: scrolled to the end, the last card ends above the action bar (and the tab bar, whose height is var(--tabbar-h)).
  await hm.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const end = await hm.evaluate(() => {
    const panel = document.getElementById("profile-panel")!;
    const last = panel.lastElementChild as HTMLElement;
    const bar = document.querySelector<HTMLElement>('[data-testid="profile-actions"]')!;
    return { lastBottom: last.getBoundingClientRect().bottom, barTop: bar.getBoundingClientRect().top, barBottom: bar.getBoundingClientRect().bottom, tabTop: document.querySelector<HTMLElement>('nav[aria-label="Sections"]')!.getBoundingClientRect().top };
  });
  expect(end.lastBottom).toBeLessThanOrEqual(end.barTop);
  expect(end.barBottom).toBeLessThanOrEqual(end.tabTop + 1);
  await hm.setViewportSize({ width: 1280, height: 720 });
  // Story 10.7 fix: at 1280 wide nothing scrolls under the sticky Properties panel (Writeup and Committee sit in the left column).
  await hm.goto(danaUrl);
  await showAllSections(hm);
  await expect(hm.getByTestId("committee-card")).toBeVisible();
  await hm.evaluate(() => window.scrollTo(0, 400));
  const [panel, writeupBox, committeeBox] = await Promise.all(
    ["side-panel", "writeup-card", "committee-card"].map((id) => hm.getByTestId(id).boundingBox()),
  );
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(panel).not.toBeNull();
  expect(overlaps(panel!, writeupBox!)).toBe(false);
  expect(overlaps(panel!, committeeBox!)).toBe(false);
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitemcheckbox", { name: "Show all sections" }).click();

  // E02-REQ-25, 26: Top candidate for Dana, Strong for Eli; the list sorted by rating puts Dana first.
  // Story 9.3 (E09-REQ-08, 09): an optional one-line note goes with the rating and shows under its entry.
  await hm.getByTestId("rating-select").selectOption("__note");
  await hm.getByLabel("Note for the next change").fill("Great reference call");
  await hm.getByTestId("rating-select").selectOption({ label: "Top candidate" });
  await expect(hm.getByTestId("saved-message")).toHaveText("Rating set");
  await expect(hm.getByTestId("rating-select")).toHaveValue("top_candidate");
  await openTab(hm, "Activity");
  await expect(history(hm).first()).toContainText(`${HM_NAME} rated Top candidate`);
  await expect(history(hm).first().getByTestId("history-reason")).toHaveText("Great reference call");
  await hm.goto(eliUrl);
  // E07-REQ-32: the header says what needs the hiring manager: a new, unrated candidate with no note is New.
  await expect(hm.getByTestId("needs-you-reason")).toHaveText(/New/);
  await hm.getByTestId("rating-select").selectOption({ label: "Maybe" });
  await expect(hm.getByTestId("rating-select")).toHaveValue("maybe");
  await hm.getByTestId("rating-select").selectOption({ label: "No rating" });
  await openTab(hm, "Activity");
  await expect(history(hm).first()).toContainText(`${HM_NAME} cleared rating (was Maybe)`);
  await hm.getByTestId("rating-select").selectOption({ label: "Strong" });
  await expect(hm.getByTestId("rating-select")).toHaveValue("strong");
  await hm.goto(`${roleUrl}?sort=rating`);
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Dana Reyes");
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Top candidate");
  await hm.goto(`${roleUrl}?sort=rating&dir=desc`);
  await expect(hm.getByTestId("candidate-row").first()).toContainText("Eli Brooks");

  // E02-REQ-27, 28: move Dana with a reason; the stage shows on the profile and the list.
  await hm.goto(danaUrl);
  await move(hm, { menu: "Interview", forward: true }, "Strong theology, ready for the committee", "Move");
  await expect(hm.getByTestId("saved-message")).toHaveText("Moved to Interview");
  // E07-REQ-27, 28: past the first stage the Writeup shows; Committee waits for the last four stages.
  await expect(hm.getByTestId("writeup-card")).toBeVisible();
  await expect(hm.getByTestId("committee-card")).toHaveCount(0);
  await expect(hm.getByTestId("profile-stage")).toHaveText("Interview");
  // Story 9.2 (E09-REQ-05): the header says who moved the candidate and when.
  await expect(hm.getByTestId("stage-since")).toHaveText(`moved by ${HM_NAME}, just now`);
  await openTab(hm, "Activity");
  await expect(history(hm).first()).toContainText(`${HM_NAME} moved to Interview`);
  await expect(history(hm).first().getByTestId("history-reason")).toHaveText("Strong theology, ready for the committee");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await expect(hm.getByRole("menuitem", { name: "Interview · current" })).toHaveAttribute("aria-disabled", "true");
  await hm.keyboard.press("Escape");

  // E07-REQ-56..58: a move to a later stage needs no reason and shows no quote; a move back still needs one.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Fay Forward");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
  const forward = hm.locator("[data-testid=move-dialog][open]");
  await expect(forward.getByRole("button", { name: "Move", exact: true })).toBeEnabled();
  await forward.getByRole("button", { name: "Move", exact: true }).click();
  await expect(hm.getByTestId("saved-message")).toHaveText("Moved to Interview");
  await expect(hm.getByTestId("profile-stage")).toHaveText("Interview");
  await openTab(hm, "Activity");
  await expect(history(hm).first()).toContainText(`${HM_NAME} moved to Interview`);
  await expect(history(hm).first().getByTestId("history-reason")).toHaveCount(0);
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Applied", exact: true }).click();
  await expect(hm.locator("[data-testid=move-dialog][open]").getByRole("button", { name: "Move", exact: true })).toBeDisabled();
  await hm.keyboard.press("Escape");

  // E02-REQ-29, 30, 54, 55: decline Eli; Reopen… replaces Move; reopen with a reason.
  await hm.goto(eliUrl);
  await move(hm, { menu: "Decline…" }, "Needs more worship leading experience", "Decline");
  await expect(hm.getByTestId("profile-outcome")).toHaveText("Declined");
  await expect(hm.getByTestId("profile-decided")).toContainText(`at Applied ·`);
  await expect(hm.getByTestId("profile-decided")).toContainText(`by ${HM_NAME}`);
  await expect(hm.getByTestId("profile-outcome-reason")).toContainText("Needs more worship leading experience");
  await expect(hm.getByRole("button", { name: "Move ▾" })).toHaveCount(0);
  await move(hm, { reopen: true }, "Declined by mistake", "Reopen");
  await expect(hm.getByTestId("profile-stage")).toHaveText("Applied");
  await expect(hm.getByRole("button", { name: "Reopen…" })).toHaveCount(0);
  await openTab(hm, "Activity");
  await expect(history(hm).first()).toContainText(`${HM_NAME} reopened the application (was Declined)`);

  // E02-REQ-31, 56: a withdrawal keeps the candidate's reason.
  await move(hm, { menu: "Withdrew…" }, "Took a job in Denver", "Record withdrawal");
  await expect(hm.getByTestId("profile-outcome")).toHaveText("Withdrew");
  await expect(hm.getByTestId("profile-outcome-reason")).toContainText("Took a job in Denver");
  await expect(hm.getByRole("button", { name: "Reopen…" })).toBeVisible();

  // E02-REQ-48: record Dana's hire; a Hired application has neither Move nor Reopen.
  await hm.goto(danaUrl);
  await move(hm, { menu: "Record hire…" }, "Consistory vote", "Record hire");
  await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
  await expect(hm.getByRole("button", { name: "Move ▾" })).toHaveCount(0);
  await expect(hm.getByRole("button", { name: "Reopen…" })).toHaveCount(0);

  // E02-REQ-32: Chad reads the full history with who and when, newest first.
  await chad.goto(`${danaUrl}?tab=activity`);
  const entries = history(chad);
  // Story 8.1: the hire also records the start date, newest first.
  await expect(entries.nth(0)).toContainText(`${HM_NAME} set the start date to`);
  await expect(entries.nth(1)).toContainText(`${HM_NAME} recorded the hire at Interview`);
  await expect(entries.nth(1).getByTestId("history-reason")).toHaveText("Consistory vote");
  await expect(entries.nth(2)).toContainText(`${HM_NAME} moved to Interview`);
  await expect(entries.nth(3)).toContainText(`${HM_NAME} rated Top candidate`);
  await expect(entries.nth(4)).toContainText(`${HM_NAME} added Dana to Applied`);
  // E07-REQ-37: the Notes filter lists the two notes, newest first, and nothing else.
  await chad.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(chad.getByTestId("note")).toHaveCount(2);
  await expect(chad.getByTestId("history-entry")).toHaveCount(0);
  await expect(chad.getByTestId("note").first()).toContainText("Strong first interview.");
  await expect(chad.getByTestId("note").first().getByRole("button", { name: "Edit" })).toHaveCount(0);
  await chad.getByRole("button", { name: "Changes", exact: true }).click();
  await expect(chad.getByTestId("note")).toHaveCount(0);
  await chad.getByRole("button", { name: "All", exact: true }).click();
  await expect(entries.nth(0).locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
  await expect(chad.getByRole("button", { name: "Reopen…" })).toHaveCount(0);
  await expect(chad.getByTestId("rating-readonly")).toContainText("Top candidate · set by the hiring manager");

  // E02-REQ-42: the changes are in the audit log.
  const { rows } = await pool.query<{ action: string; outcome: string; email: string }>(
    `SELECT a.action, a.outcome, u.email FROM audit_event a JOIN "user" u ON u.id = a.actor_user_id
     WHERE u.email IN ($1, $2) AND a.outcome = 'allowed'`,
    [HM_EMAIL, CHAD_EMAIL],
  );
  const by = (email: string) => rows.filter((r) => r.email === email).map((r) => r.action);
  expect(by(CHAD_EMAIL)).toEqual(expect.arrayContaining(["note.created", "note.updated", "application.viewed"]));
  expect(by(HM_EMAIL)).toEqual(
    expect.arrayContaining([
      "note.created",
      "application.rated",
      "application.stage_changed",
      "application.declined",
      "application.reopened",
      "application.withdrew",
      "application.hired",
    ]),
  );
  await pool.end();
  await chadContext.close();
  await hmContext.close();
});
