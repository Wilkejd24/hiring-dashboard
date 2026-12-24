import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab, showAllSections } from "./profile-tabs";
import { startDateIn } from "./hired-dialog";

/**
 * Story 3.4 (E03-REQ-37..53): the hiring manager records committee feedback,
 * then a Recommended committee vote, which offers "Move to Consistory vote"
 * through the existing Move dialog (nothing moves until confirmed), then an
 * Approved consistory vote, which offers Record hire. Both votes show with
 * their dates on the profile and the candidate list; an interviewer reads
 * feedback and votes with no buttons.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "vera.voter@example.org";
const HM_NAME = "Vera Voter";
const CHAD_EMAIL = "otto.observer@example.org";
const ROLE = "Worship Director";
const CANDIDATE = "Jordan Ellis";
const SOURCE = "Personnel committee chair";
const FEEDBACK = "The committee liked Jordan's plan for the choir.\nThey asked for one more reference.";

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

/** Today in the church's time zone, as the page shows it ("Dec 18"). */
const todayShown = () => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }).format(new Date());

test("hiring manager records feedback and both votes; each vote offers the next move; the list and an interviewer see them", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    // The first link request creates the admin only while there are no users (see roles.spec.ts).
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
    await addUser(pool, CHAD_EMAIL, "Otto Observer", "interviewer");

    // The hiring manager opens a role (default stages include "Consistory vote") and adds Jordan.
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
    await hm.getByRole("button", { name: "+ Add candidate" }).click();
    await hm.getByTestId("add-candidate-dialog").getByLabel("Name").fill(CANDIDATE);
    await hm.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: CANDIDATE, level: 1 })).toBeVisible();
    const profileUrl = hm.url();
    await showAllSections(hm);
    const stageBefore = await hm.getByTestId("profile-stage").innerText();

    const card = hm.getByTestId("committee-card");
    await expect(card.getByTestId("feedback-empty")).toHaveText("No committee feedback yet.");
    await expect(card.getByTestId("vote-committee-none")).toHaveText("No vote yet");

    // E03-REQ-37: feedback with today's date, a source and text.
    await card.getByRole("button", { name: "Add feedback" }).click();
    const feedbackDialog = hm.getByTestId("feedback-dialog");
    await feedbackDialog.getByLabel("From").fill(SOURCE);
    await feedbackDialog.getByLabel("What they said").fill(FEEDBACK);
    await feedbackDialog.getByRole("button", { name: "Save feedback" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Committee feedback saved");
    await expect(card.getByTestId("feedback-source")).toHaveText(SOURCE);
    await expect(card.getByTestId("feedback-date")).toHaveText(`· ${todayShown()}`);
    await expect(card.getByTestId("feedback-body")).toHaveText(FEEDBACK);

    // E03-REQ-44: no consistory vote before a Recommended committee vote (no Record button).
    await expect(card.getByTestId("vote-consistory").getByRole("button")).toHaveCount(0);

    // E03-REQ-42, 47: committee vote Recommended, dated today by default.
    await card.getByTestId("vote-committee").getByRole("button", { name: "Record…" }).click();
    const voteDialog = hm.getByTestId("vote-dialog");
    await voteDialog.getByLabel("Recommended").check();
    await voteDialog.getByLabel("Note (optional)").fill("Unanimous.");
    // E07-REQ-44: the move is offered in the same dialog, ticked by default; unticked here to keep the offered-move path.
    await expect(voteDialog.getByLabel("Also move to Consistory vote")).toBeChecked();
    await voteDialog.getByLabel("Also move to Consistory vote").uncheck();
    await voteDialog.getByRole("button", { name: "Save vote" }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Committee vote saved");
    await expect(card.getByTestId("vote-committee-current")).toHaveText(`Recommended · ${todayShown()}`);
    await expect(card.getByTestId("vote-committee-note")).toHaveText("Unanimous.");

    // The offer opens the existing Move dialog prefilled; Cancel changes nothing.
    const saved = card.getByTestId("vote-saved");
    await expect(saved).toContainText("Committee vote saved: Recommended.");
    await saved.getByRole("button", { name: "Move to Consistory vote…" }).click();
    // The header's Move ▾ keeps its own (closed) dialog in the page: take the open one.
    const moveDialog = hm.locator("[data-testid=move-dialog][open]");
    await expect(moveDialog.getByRole("heading", { name: "Move to Consistory vote" })).toBeVisible();
    await expect(moveDialog.getByLabel("Reason")).toHaveValue(`Committee vote: Recommended (${todayShown()}).`);
    await moveDialog.getByRole("button", { name: "Cancel" }).click();
    await hm.reload();
    await expect(hm.getByTestId("profile-stage")).toHaveText(stageBefore);
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").first()).toContainText(`${HM_NAME} recorded the committee vote: Recommended`);
    await openTab(hm, "Overview");
    // E07-REQ-32: the header line says the next step is waiting and offers the same move.
    await expect(hm.getByTestId("needs-you-line")).toContainText("Next step waiting");
    await expect(hm.getByTestId("needs-you-line").getByRole("button", { name: "Move to Consistory vote…" })).toBeVisible();

    // E03-REQ-43, 47: consistory vote Approved offers Record hire; nothing is hired until confirmed.
    await card.getByTestId("vote-consistory").getByRole("button", { name: "Record…" }).click();
    await voteDialog.getByLabel("Approved").check();
    // E07-REQ-45: "Also record the hire" is ticked by default with an editable reason; unticked here.
    await expect(voteDialog.getByLabel("Also record the hire")).toBeChecked();
    await expect(voteDialog.getByLabel("Reason for the hire")).toHaveValue(`Consistory vote: Approved (${todayShown()}).`);
    await voteDialog.getByLabel("Also record the hire").uncheck();
    await voteDialog.getByRole("button", { name: "Save vote" }).click();
    await expect(card.getByTestId("vote-consistory-current")).toHaveText(`Approved · ${todayShown()}`);
    await card.getByTestId("vote-saved").getByRole("button", { name: "Record hire…" }).click();
    // Story 8.1: the offered hire opens the Hired dialog, with the reason from the vote and a start date to enter.
    const hiredDialog = hm.getByTestId("hired-dialog");
    await expect(hiredDialog.getByRole("heading", { name: /^Record hire/ })).toBeVisible();
    await expect(hiredDialog.getByLabel("Reason", { exact: true })).toHaveValue(`Consistory vote: Approved (${todayShown()}).`);
    await expect(hiredDialog.getByRole("button", { name: "Record hire", exact: true })).toBeDisabled();
    await hiredDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(hm.getByTestId("profile-outcome")).toHaveCount(0);

    // E03-REQ-45: a correction keeps the earlier entry.
    await card.getByTestId("vote-committee").getByRole("button", { name: "Correct…" }).click();
    await expect(voteDialog.getByRole("button", { name: "Save correction" })).toBeDisabled();
    await voteDialog.getByLabel("Declined").check();
    await voteDialog.getByLabel("Reason for the correction").fill("Minutes show it failed.");
    await voteDialog.getByRole("button", { name: "Save correction" }).click();
    await expect(voteDialog.getByRole("alert")).toHaveText("Correct the consistory vote first.");
    await voteDialog.getByRole("button", { name: "Cancel" }).click();

    // E03-REQ-48: the candidate list shows both votes with dates.
    await hm.goto(roleUrl);
    const row = hm.getByTestId("candidate-row").filter({ hasText: CANDIDATE });
    await expect(row.getByTestId("votes-committee")).toHaveText(`Committee: Recommended · ${todayShown()}`);
    await expect(row.getByTestId("votes-consistory")).toHaveText(`Consistory: Approved · ${todayShown()}`);

    // E07-REQ-44, 45, 47: with the boxes left ticked, one dialog per vote records the vote, then the move, then the hire.
    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "+ Add candidate" }).click();
    await hm.getByTestId("add-candidate-dialog").getByLabel("Name").fill("Kit Followup");
    await hm.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: "Kit Followup", level: 1 })).toBeVisible();
    await hm.getByTestId("committee-card").getByTestId("vote-committee").getByRole("button", { name: "Record…" }).click();
    await voteDialog.getByLabel("Recommended").check();
    await voteDialog.getByRole("button", { name: "Save vote" }).click();
    await expect(hm.getByTestId("profile-stage")).toHaveText("Consistory vote");
    await expect(hm.getByTestId("vote-saved")).toContainText("Moved to Consistory vote.");
    await hm.getByTestId("committee-card").getByTestId("vote-consistory").getByRole("button", { name: "Record…" }).click();
    await voteDialog.getByLabel("Approved").check();
    // Story 8.1: the hire asked for in this dialog needs its start date.
    await expect(voteDialog.getByRole("button", { name: "Save vote" })).toBeDisabled();
    await voteDialog.getByLabel("Start date").fill(startDateIn());
    await voteDialog.getByRole("button", { name: "Save vote" }).click();
    await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
    await openTab(hm, "Activity");
    // Three separate recorded actions: two votes, a move and a hire, each its own entry.
    await expect(hm.getByTestId("history-entry").filter({ hasText: "recorded the committee vote" })).toHaveCount(1);
    await expect(hm.getByTestId("history-entry").filter({ hasText: "moved to Consistory vote" })).toHaveCount(1);
    await expect(hm.getByTestId("history-entry").filter({ hasText: "recorded the consistory vote" })).toHaveCount(1);
    await expect(hm.getByTestId("history-entry").filter({ hasText: "recorded the hire" })).toHaveCount(1);
    await openTab(hm, "Overview");

    // E07-REQ-48: the vote saves, the move fails: the dialog says so, with Try again for the move only.
    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "+ Add candidate" }).click();
    await hm.getByTestId("add-candidate-dialog").getByLabel("Name").fill("Lou Followfail");
    await hm.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: "Lou Followfail", level: 1 })).toBeVisible();
    await hm.getByTestId("committee-card").getByTestId("vote-committee").getByRole("button", { name: "Record…" }).click();
    await voteDialog.getByLabel("Recommended").check();
    let actionsSeen = 0;
    await hm.route("**/*", (route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
        actionsSeen += 1;
        if (actionsSeen >= 2) return route.abort();
      }
      return route.continue();
    });
    await voteDialog.getByRole("button", { name: "Save vote" }).click();
    await expect(hm.getByTestId("vote-followup-failed")).toContainText("The vote was recorded.");
    await hm.unroute("**/*");
    await hm.getByTestId("vote-dialog").getByRole("button", { name: "Try again" }).click();
    await expect(hm.getByTestId("profile-stage")).toHaveText("Consistory vote");

    // E03-REQ-38, 53: the interviewer reads feedback and votes, with no buttons.
    const chadContext = await browser.newContext();
    const chad = await chadContext.newPage();
    await signIn(chad, CHAD_EMAIL);
    await chad.goto(profileUrl);
    await showAllSections(chad);
    const chadCard = chad.getByTestId("committee-card");
    await expect(chadCard.getByTestId("feedback-body")).toHaveText(FEEDBACK);
    await expect(chadCard.getByTestId("vote-committee-current")).toHaveText(`Recommended · ${todayShown()}`);
    await expect(chadCard.getByTestId("vote-consistory-current")).toHaveText(`Approved · ${todayShown()}`);
    await expect(chadCard.getByRole("button")).toHaveCount(0);

    await chadContext.close();
    await hmContext.close();
  } finally {
    await pool.end();
  }
});
