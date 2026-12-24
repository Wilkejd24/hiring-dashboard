import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab, showAllSections } from "./profile-tabs";

/**
 * Story 3.1 (E03-REQ-01..06): the hiring manager writes the four-part writeup;
 * a second tab with a stale copy is refused and shown the newer text; an
 * interviewer reads the writeup with no Edit; history lists each change.
 * Story 3.2 (E03-REQ-08..13): Draft with AI through the fake adapter
 * (`AI_DRAFT_TRANSPORT=fake` in playwright.config.ts; the API is never called).
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "wendy.writer@example.org";
const HM_NAME = "Wendy Writer";
const CHAD_EMAIL = "rhea.reader@example.org";
const CHAD_NAME = "Rhea Reader";
const ROLE = "Writeup Children's Director";
const CANDIDATE = "Sam Rivera";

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

const TEXTS = {
  "Summary of the candidate": "Six years leading children's ministry at a sister church.",
  "What we like about them": "Patient and organised.\nVolunteers trust Sam.",
  "Concerns we still have": "Has not managed a budget.",
  "Specific questions we still need answered": "How would Sam recruit Sunday school teachers?",
} as const;

test("hiring manager writes the writeup; a stale tab is refused with the newer text; an interviewer reads it without Edit", async ({ browser }) => {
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
    await addUser(pool, CHAD_EMAIL, CHAD_NAME, "interviewer");

    // The hiring manager opens a role and adds Sam.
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

    // No writeup yet: "No writeup yet" and Write (acceptance criterion 2).
    const card = hm.getByTestId("writeup-card");
    await expect(card.getByTestId("writeup-empty")).toHaveText("No writeup yet.");
    await card.getByRole("button", { name: "Write" }).click();
    for (const [label, text] of Object.entries(TEXTS)) await card.getByLabel(label).fill(text);
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Writeup saved");

    // E03-REQ-06: all four texts, "Last changed by <name>" and the time.
    await expect(card.getByTestId("writeup-summary")).toHaveText(TEXTS["Summary of the candidate"]);
    await expect(card.getByTestId("writeup-strengths")).toHaveText(TEXTS["What we like about them"]);
    await expect(card.getByTestId("writeup-concerns")).toHaveText(TEXTS["Concerns we still have"]);
    await expect(card.getByTestId("writeup-questions")).toHaveText(TEXTS["Specific questions we still need answered"]);
    await expect(card.getByTestId("writeup-last-changed")).toHaveText(new RegExp(`^Last changed by ${HM_NAME} · \\w{3} \\d{1,2}, \\d{1,2}:\\d{2}\\s[AP]M$`));
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").first()).toContainText(`${HM_NAME} updated the writeup`);
    await openTab(hm, "Overview");

    // A second tab opens the profile now (version 1) and is left open.
    const staleTab = await hmContext.newPage();
    await staleTab.goto(profileUrl);
    await showAllSections(staleTab);
    await expect(staleTab.getByTestId("writeup-questions")).toHaveText(TEXTS["Specific questions we still need answered"]);

    // The first tab saves a change (version 2).
    const newerQuestion = "How would Sam recruit teachers, and what about camp?";
    await card.getByRole("button", { name: "Edit" }).click();
    await card.getByLabel("Specific questions we still need answered").fill(newerQuestion);
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card.getByTestId("writeup-questions")).toHaveText(newerQuestion);

    // E03-REQ-05: the stale tab's save is refused and shows the newer text.
    const staleCard = staleTab.getByTestId("writeup-card");
    await staleCard.getByRole("button", { name: "Edit" }).click();
    await expect(staleCard.getByLabel("Specific questions we still need answered")).toHaveValue(TEXTS["Specific questions we still need answered"]);
    await staleCard.getByLabel("Summary of the candidate").fill("My older summary");
    await staleCard.getByRole("button", { name: "Save", exact: true }).click();
    const conflict = staleCard.getByTestId("writeup-conflict");
    await expect(conflict).toContainText(`${HM_NAME} changed this writeup after you opened it`);
    await expect(conflict.getByTestId("writeup-newer-questions")).toHaveText(newerQuestion);
    // The typed draft is replaced only after the same question as leaving; Cancel keeps it.
    let asked = "";
    staleTab.once("dialog", (d) => {
      asked = d.message();
      void d.dismiss();
    });
    await conflict.getByRole("button", { name: "Use the newer text" }).click();
    expect(asked).toBe("Discard your unsaved writeup?");
    await expect(staleCard.getByLabel("Summary of the candidate")).toHaveValue("My older summary");
    staleTab.once("dialog", (d) => void d.accept());
    await conflict.getByRole("button", { name: "Use the newer text" }).click();
    await expect(staleCard.getByLabel("Specific questions we still need answered")).toHaveValue(newerQuestion);
    await expect(staleCard.getByLabel("Summary of the candidate")).toHaveValue(TEXTS["Summary of the candidate"]);
    await staleCard.getByLabel("Concerns we still have").fill("Budget experience is thin; ask at the committee interview.");
    await staleCard.getByRole("button", { name: "Save", exact: true }).click();
    await expect(staleCard.getByTestId("writeup-concerns")).toHaveText("Budget experience is thin; ask at the committee interview.");
    await expect(staleCard.getByTestId("writeup-questions")).toHaveText(newerQuestion);
    await staleTab.close();

    // E03-REQ-04: history lists each change.
    await hm.reload();
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").filter({ hasText: `${HM_NAME} updated the writeup` })).toHaveCount(3);
    await openTab(hm, "Overview");

    // E03-REQ-03 (Q1): the interviewer reads the writeup, with no Edit or Write.
    const chadContext = await browser.newContext();
    const chad = await chadContext.newPage();
    await signIn(chad, CHAD_EMAIL);
    await chad.goto(profileUrl);
    await showAllSections(chad);
    const chadCard = chad.getByTestId("writeup-card");
    await expect(chadCard.getByTestId("writeup-questions")).toHaveText(newerQuestion);
    await expect(chadCard.getByTestId("writeup-last-changed")).toContainText(`Last changed by ${HM_NAME}`);
    await expect(chadCard.getByRole("button")).toHaveCount(0);

    await chadContext.close();
    await hmContext.close();
  } finally {
    await pool.end();
  }
});

/** The fake adapter's fixed texts (`FAKE_DRAFT` in src/platform/ai.ts). */
const AI_TEXTS = {
  "Summary of the candidate": "AI draft: an experienced ministry leader with several years in the role's area.",
  "What we like about them": "AI draft: warm with volunteers; organised.",
  "Concerns we still have": "AI draft: the documents say little about budgets.",
  "Specific questions we still need answered": "AI draft: how would they build the volunteer team in the first year?",
} as const;
const REPLACE = "Replace what you've typed with an AI draft?";
const DRAFT_FAILED = "The draft didn't work. Try again, or write it yourself.";

test("hiring manager drafts the writeup with AI, edits and saves it; history says drafted with AI; a failed draft keeps the text", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    // Idempotent: creates the admin if this test runs alone, then the two staff users.
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
    await addUser(pool, CHAD_EMAIL, CHAD_NAME, "interviewer");

    const hmContext = await browser.newContext();
    const hm = await hmContext.newPage();
    await signIn(hm, HM_EMAIL);
    await hm.getByRole("button", { name: "+ New role" }).click();
    await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("Writeup Worship Leader");
    await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(hm).toHaveURL(/\/setup$/);
    const roleUrl = hm.url().replace(/\/setup$/, "");
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");

    async function addCandidate(name: string) {
      await hm.goto(roleUrl);
      await hm.getByRole("button", { name: "+ Add candidate" }).click();
      await hm.getByTestId("add-candidate-dialog").getByLabel("Name").fill(name);
      await hm.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
      await expect(hm.getByRole("heading", { name, level: 1 })).toBeVisible();
      return hm.url();
    }

    // E03-REQ-08: "No writeup yet" offers Draft with AI, which opens the editor filled with the draft.
    const profileUrl = await addCandidate("Dana Draft");
    await showAllSections(hm);
    const card = hm.getByTestId("writeup-card");
    await expect(card.getByTestId("writeup-empty")).toHaveText("No writeup yet.");
    await card.getByRole("button", { name: "Draft with AI" }).click();
    for (const [label, text] of Object.entries(AI_TEXTS)) await expect(card.getByLabel(label)).toHaveValue(text);
    await expect(card.getByTestId("writeup-ai-note")).toHaveText("AI draft — check every line before saving.");

    // E03-REQ-10: nothing is stored until Save.
    expect((await pool.query(`SELECT 1 FROM candidate_writeup w JOIN application a ON a.id = w.application_id JOIN person p ON p.id = a.person_id WHERE p.name = 'Dana Draft'`)).rowCount).toBe(0);

    // Replacing text in the editor asks first; Cancel keeps it.
    const edited = "Dana has led worship for eight years (checked against the resume).";
    await card.getByLabel("Summary of the candidate").fill(edited);
    let asked = "";
    hm.once("dialog", (d) => {
      asked = d.message();
      void d.dismiss();
    });
    await card.getByRole("button", { name: "Draft with AI" }).click();
    await expect.poll(() => asked).toBe(REPLACE);
    await expect(card.getByLabel("Summary of the candidate")).toHaveValue(edited);

    // E03-REQ-11, acceptance: edit and save; the saved texts show, and the history says drafted with AI.
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Writeup saved");
    await expect(card.getByTestId("writeup-summary")).toHaveText(edited);
    await expect(card.getByTestId("writeup-concerns")).toHaveText(AI_TEXTS["Concerns we still have"]);
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").first()).toContainText(`${HM_NAME} saved the writeup (drafted with AI)`);
    await openTab(hm, "Overview");

    // A plain edit afterwards is an ordinary update, and the AI note is gone.
    await card.getByRole("button", { name: "Edit" }).click();
    await expect(card.getByTestId("writeup-ai-note")).toHaveCount(0);
    await card.getByLabel("Concerns we still have").fill("Budget experience to confirm.");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card.getByTestId("writeup-concerns")).toHaveText("Budget experience to confirm.");
    await hm.reload();
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").first()).toContainText(`${HM_NAME} updated the writeup`);
    await openTab(hm, "Overview");
    await openTab(hm, "Activity");
    await expect(hm.getByTestId("history-entry").filter({ hasText: "saved the writeup (drafted with AI)" })).toHaveCount(1);
    await openTab(hm, "Overview");

    // E03-REQ-13: a failed draft shows the message and keeps the editor's text.
    await addCandidate("Fay AI-FAIL Stone");
    await card.getByRole("button", { name: "Write" }).click();
    await card.getByLabel("Summary of the candidate").fill("My own words.");
    hm.once("dialog", (d) => void d.accept());
    await card.getByRole("button", { name: "Draft with AI" }).click();
    await expect(card.getByRole("alert")).toContainText(DRAFT_FAILED);
    await expect(card.getByLabel("Summary of the candidate")).toHaveValue("My own words.");
    await expect(card.getByTestId("writeup-ai-note")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Draft with AI" })).toBeEnabled();

    // E03-REQ-53: an interviewer sees no Draft with AI (nor Edit).
    const chadContext = await browser.newContext();
    const chad = await chadContext.newPage();
    await signIn(chad, CHAD_EMAIL);
    await chad.goto(profileUrl);
    await showAllSections(chad);
    await expect(chad.getByTestId("writeup-summary")).toHaveText(edited);
    await expect(chad.getByTestId("writeup-card").getByRole("button")).toHaveCount(0);

    await chadContext.close();
    await hmContext.close();
  } finally {
    await pool.end();
  }
});
