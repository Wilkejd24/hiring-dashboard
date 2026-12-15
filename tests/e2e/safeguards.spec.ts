import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab, showAllSections } from "./profile-tabs";
import { recordHireDialog } from "./hired-dialog";

/**
 * Story 6.5 (E06-REQ-24..26): the works-with-minors checklist on a profile. Hired
 * is refused while the background check is not Cleared; an interviewer reads
 * the checklist without a control.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "sasha.safeguards@example.org";
const HM_NAME = "Sasha Safeguards";
const IVY_EMAIL = "ines.interviewer@example.org";
const ROLE = "Nursery Coordinator (safeguards e2e)";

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
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

async function addUser(email: string, name: string, appRole: string) {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true)
       ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), name, email, appRole],
    );
  } finally {
    await pool.end();
  }
}

/** Story 8.1: Move ▾ → Record hire… opens the Hired dialog, which shows the works-with-minors check first. */
async function openHiredDialog(page: Page) {
  await page.getByRole("button", { name: "Move ▾" }).click();
  await page.getByRole("menuitem", { name: "Record hire…" }).click();
  return page.getByTestId("hired-dialog");
}

test("works-with-minors checklist: the background check gates Record hire", async ({ browser }) => {
  // Sign-in link opens are rate-limited across the run: allow for the waits.
  test.setTimeout(240_000);
  await addUser(HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(IVY_EMAIL, "Ines Interviewer", "interviewer");

  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);

  // A works-with-minors role, opened, with one candidate.
  await hm.getByRole("button", { name: "+ New role" }).click();
  const newRole = hm.getByTestId("new-role-dialog");
  await newRole.getByLabel("Title").fill(ROLE);
  await newRole.getByLabel("Works with minors").check();
  await newRole.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.getByRole("link", { name: "Candidates" }).click();
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Sam Rivera");
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name: "Sam Rivera", level: 1 })).toBeVisible();
  const samUrl = hm.url();
  await showAllSections(hm);

  // E06-REQ-24: the card shows the background check, not started.
  const card = hm.getByTestId("safeguard-checklist");
  await expect(card.getByRole("heading", { name: "Works-with-minors checklist" })).toBeVisible();
  await expect(card.getByTestId("safeguard-status")).toHaveText("Not complete");
  const check = card.getByLabel("Background check");
  await expect(check).toHaveValue("not_started");
  await expect(card.getByTestId("safeguard-set")).toHaveText("Not set yet");

  // E07-REQ-46: an Approved consistory vote can't also record the hire while the background check is open.
  const committee = hm.getByTestId("committee-card");
  const voteDialog = hm.getByTestId("vote-dialog");
  await committee.getByTestId("vote-committee").getByRole("button", { name: "Record…" }).click();
  await voteDialog.getByLabel("Recommended").check();
  await voteDialog.getByLabel("Also move to Consistory vote").uncheck();
  await voteDialog.getByRole("button", { name: "Save vote" }).click();
  await expect(committee.getByTestId("vote-committee-current")).toContainText("Recommended");
  await committee.getByTestId("vote-consistory").getByRole("button", { name: "Record…" }).click();
  await voteDialog.getByLabel("Approved").check();
  await expect(voteDialog.getByLabel("Also record the hire")).toBeDisabled();
  await expect(voteDialog.getByLabel("Also record the hire")).not.toBeChecked();
  await expect(voteDialog.getByTestId("also-hire-blocked")).toContainText("Background check still open");
  await voteDialog.getByRole("button", { name: "Save vote" }).click();
  await expect(hm.getByTestId("profile-outcome")).toHaveCount(0);

  // E06-REQ-26, E08-REQ-03: the Hired dialog shows the check first and won't record the hire, naming the open item.
  const refused = await openHiredDialog(hm);
  await expect(refused.getByTestId("hired-minors")).toContainText("Background check");
  await expect(refused.getByTestId("hired-blocked")).toContainText("Still open: Background check.");
  await expect(refused.getByRole("button", { name: "Record hire", exact: true })).toBeDisabled();
  await refused.getByRole("button", { name: "Cancel" }).click();
  await expect(refused).toBeHidden();

  // E06-REQ-25: Submitted, then Cleared; each saves at once with who and when.
  await check.selectOption("submitted");
  await expect(card.getByTestId("safeguard-set")).toContainText(`by ${HM_NAME}`);
  await check.selectOption("cleared");
  await expect(card.getByTestId("safeguard-status")).toHaveText("Complete");
  await hm.reload();
  await expect(hm.getByTestId("safeguard-checklist").getByLabel("Background check")).toHaveValue("cleared");
  // E07-REQ-33, 34: the badge follows a change at once; when the save fails, status and badge go back and the error box shows.
  await hm.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await hm.getByTestId("safeguard-checklist").getByLabel("Background check").selectOption("not_cleared");
  await expect(hm.getByTestId("safeguard-checklist").getByRole("alert")).toContainText("Couldn't save");
  await expect(hm.getByTestId("safeguard-checklist").getByLabel("Background check")).toHaveValue("cleared");
  await expect(hm.getByTestId("safeguard-status")).toHaveText("Complete");
  await hm.unroute("**/*");
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("set Background check to Cleared");

  // An interviewer reads the checklist without a control.
  const ivyContext = await browser.newContext();
  const ivy = await ivyContext.newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(samUrl);
  await showAllSections(ivy);
  const ivyCard = ivy.getByTestId("safeguard-checklist");
  await expect(ivyCard.getByTestId("safeguard-state")).toHaveText("Cleared");
  await expect(ivyCard.getByRole("combobox")).toHaveCount(0);
  await ivyContext.close();

  // Cleared: the hire is recorded.
  const done = await recordHireDialog(hm, { reason: "Approved by the consistory." });
  await expect(done).toBeHidden();
  await expect(hm.getByTestId("profile-outcome")).toContainText("Hired");
  await hmContext.close();
});
