import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Story 3.1 (E03-REQ-01..06): the hiring manager writes the four-part writeup;
 * a second tab with a stale copy is refused and shown the newer text; an
 * interviewer reads the writeup with no Edit; history lists each change.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "wendy.writer@example.org";
const HM_NAME = "Wendy Writer";
const CHAD_EMAIL = "rhea.reader@example.org";
const CHAD_NAME = "Rhea Reader";
const ROLE = "Children's Director";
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
  await expect(page).toHaveURL(/\/$/);
}

async function addUser(pool: Pool, email: string, name: string, appRole: string) {
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true)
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
    await hm.getByRole("button", { name: "Role status ▾" }).click();
    await hm.getByRole("menuitem", { name: "Open role…" }).click();
    await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "+ Add candidate" }).click();
    await hm.getByTestId("add-candidate-dialog").getByLabel("Name").fill(CANDIDATE);
    await hm.getByTestId("add-candidate-dialog").getByRole("button", { name: "Add candidate" }).click();
    await expect(hm.getByRole("heading", { name: CANDIDATE, level: 1 })).toBeVisible();
    const profileUrl = hm.url();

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
    await expect(hm.getByTestId("history-entry").first()).toContainText(`${HM_NAME} updated the writeup`);

    // A second tab opens the profile now (version 1) and is left open.
    const staleTab = await hmContext.newPage();
    await staleTab.goto(profileUrl);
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
    await expect(hm.getByTestId("history-entry").filter({ hasText: `${HM_NAME} updated the writeup` })).toHaveCount(3);

    // E03-REQ-03 (Q1): the interviewer reads the writeup, with no Edit or Write.
    const chadContext = await browser.newContext();
    const chad = await chadContext.newPage();
    await signIn(chad, CHAD_EMAIL);
    await chad.goto(profileUrl);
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
