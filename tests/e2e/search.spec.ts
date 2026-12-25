import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { buildPdf } from "../fixtures/pdf";
import { openTab } from "./profile-tabs";

/**
 * Story 2.5: find a candidate. The header search box, the minimum length,
 * results across roles, document and note snippets, the role menu, the
 * "Not searchable" badge, and an interviewer getting the same results.
 * The e2e server has no Vision key: these documents all have a text layer.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "quinn.search@example.org";
const HM_NAME = "Quinn Search";
const CHAD_EMAIL = "chad.quill@example.org";
const CHAD_NAME = "Chad Quill";
const WORD = "Quechua";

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
  await page.getByRole("button", { name: "Email me a code" }).click();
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

async function openRole(page: Page, title: string): Promise<string> {
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  const dialog = page.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  return roleUrl;
}

async function addCandidate(page: Page, roleUrl: string, name: string): Promise<string> {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

async function uploadFiles(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await openTab(page, "Application");
  const card = page.getByTestId("documents-card");
  const before = await card.getByTestId("document-row").count();
  await card.getByTestId("document-file-input").setInputFiles(files);
  await expect(card.getByTestId("document-row")).toHaveCount(before + files.length);
}

/** Searches from the header box, as a user would. */
async function headerSearch(page: Page, q: string) {
  const box = page.getByRole("searchbox", { name: "Search candidates" });
  await box.fill(q);
  await box.press("Enter");
  // The results of these words: the page changes in place, so an earlier search is on screen until then.
  await expect(page).toHaveURL((url) => url.pathname === "/search" && url.searchParams.get("q") === q);
}

const pdf = (text: string) => Buffer.from(buildPdf([{ text }]));
// A 1x1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/** The visible results: name, then each snippet line "label|text". */
async function resultsOf(page: Page) {
  return page.getByTestId("search-result").evaluateAll((rows) =>
    rows.map((row) => ({
      name: row.querySelector("[data-testid=search-result-name]")?.textContent ?? "",
      snippets: Array.from(row.querySelectorAll("[data-testid=search-snippet]")).map(
        (s) => `${s.querySelector("[data-testid=search-snippet-label]")?.textContent}|${s.querySelector("[data-testid=search-snippet-text]")?.textContent}`,
      ),
      marks: Array.from(row.querySelectorAll("mark")).map((m) => m.textContent),
    })),
  );
}

test("find a candidate: header search, minimum length, results across roles, snippets, role menu; the interviewer gets the same", async ({ browser }) => {
  test.setTimeout(240_000);

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a code" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, CHAD_EMAIL, CHAD_NAME, "interviewer");

  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);

  // Two roles; Rosa's resume and Tomas's reference letter both mention the word.
  const choirUrl = await openRole(hm, "Search Choir Director");
  const youthUrl = await openRole(hm, "Search Youth Leader");
  const rosaUrl = await addCandidate(hm, choirUrl, "Rosa Quintanilla");
  await uploadFiles(hm, [
    { name: "Resume.pdf", mimeType: "application/pdf", buffer: pdf(`Rosa Quintanilla. Fluent in ${WORD} and Spanish; led a bilingual choir for six years.`) },
    { name: "Certificate photo.png", mimeType: "image/png", buffer: PNG },
  ]);
  const tomasUrl = await addCandidate(hm, youthUrl, "Tomas Achterberg");
  await uploadFiles(hm, [
    { name: "Reference letter.pdf", mimeType: "application/pdf", buffer: pdf(`Tomas led our ${WORD} hymn nights and trained twelve volunteer musicians.`) },
  ]);

  // E02-REQ-45, E02-UX-39: after a reload the photo shows "Not searchable", with its explanation on focus.
  await expect
    .poll(async () => {
      await hm.goto(`${rosaUrl}?tab=application`);
      return hm.getByTestId("not-searchable").count();
    })
    .toBe(1);
  const photoRow = hm.getByTestId("document-row").filter({ hasText: "Certificate photo.png" });
  await expect(photoRow.getByTestId("not-searchable")).toBeVisible();
  await expect(hm.getByTestId("document-row").filter({ hasText: "Resume.pdf" }).getByTestId("not-searchable")).toHaveCount(0);
  await photoRow.getByTestId("not-searchable").focus();
  await expect(photoRow.getByRole("tooltip")).toBeVisible();
  await expect(photoRow.getByRole("tooltip")).toHaveText("We couldn't read text in this file, so search won't find words in it.");

  // Chad writes a note on Tomas.
  const chadContext = await browser.newContext();
  const chad = await chadContext.newPage();
  await signIn(chad, CHAD_EMAIL);
  await chad.goto(tomasUrl);
  await chad.getByRole("button", { name: "Note", exact: true }).click();
  await chad.getByPlaceholder("Write a note for the team…").fill(`Grew up speaking ${WORD} with his grandmother in Cusco before college.`);
  await chad.getByRole("button", { name: "Save note" }).click();
  await expect(chad.getByTestId("note").first()).toContainText("grandmother");

  // E02-UX-90, 91: every staff page has the search box; one character runs nothing.
  await hm.goto(choirUrl);
  await expect(hm.getByRole("search")).toBeVisible();
  const before = Number((await pool.query(`SELECT count(*) FROM audit_event WHERE action = 'candidate.searched'`)).rows[0].count);
  await headerSearch(hm, "Q");
  await expect(hm.getByTestId("search-status")).toHaveText("Type at least 2 characters.");
  await expect(hm.getByTestId("search-result")).toHaveCount(0);
  expect(Number((await pool.query(`SELECT count(*) FROM audit_event WHERE action = 'candidate.searched'`)).rows[0].count)).toBe(before);

  // E02-REQ-37, 38, 39: results across roles, the documents and the note named, the word highlighted.
  await headerSearch(hm, WORD);
  await expect
    .poll(async () => {
      await hm.reload();
      return (await resultsOf(hm)).map((r) => r.snippets.length).reduce((a, b) => a + b, 0);
    })
    .toBe(3);
  await expect(hm.getByRole("heading", { level: 1 })).toHaveText(`“${WORD}”`);
  await expect(hm.getByTestId("search-status")).toHaveText("2 candidates · names, email addresses, notes and document text");
  const hmResults = await resultsOf(hm);
  expect(hmResults.map((r) => r.name).sort()).toEqual(["Rosa Quintanilla", "Tomas Achterberg"]);
  const rosa = hmResults.find((r) => r.name === "Rosa Quintanilla")!;
  expect(rosa.snippets).toHaveLength(1);
  expect(rosa.snippets[0]).toMatch(new RegExp(`^In Resume\\.pdf\\|“.*${WORD}.*”$`));
  const tomas = hmResults.find((r) => r.name === "Tomas Achterberg")!;
  expect(tomas.snippets.map((s) => s.split("|")[0]).sort()).toEqual(["In Reference letter.pdf", `In a note by ${CHAD_NAME}`]);
  for (const r of hmResults) expect(r.marks.every((m) => m === WORD)).toBe(true);
  await expect(hm.getByTestId("search-result").filter({ hasText: "Tomas Achterberg" })).toContainText("Search Youth Leader");

  // E02-UX-92: the "In" menu reruns the search for one role.
  await hm.getByLabel("In", { exact: true }).selectOption({ label: "Search Choir Director" });
  await expect(hm).toHaveURL(/role=[0-9a-f-]+/);
  await expect(hm.getByTestId("search-result")).toHaveCount(1);
  await expect(hm.getByTestId("search-result")).toContainText("Rosa Quintanilla");
  await hm.getByLabel("In", { exact: true }).selectOption({ label: "All roles" });
  await expect(hm.getByTestId("search-result")).toHaveCount(2);

  // A result opens the profile.
  await hm.getByRole("link", { name: "Rosa Quintanilla" }).click();
  await expect(hm).toHaveURL(rosaUrl);

  // E02-UX-96: no results.
  await headerSearch(hm, "Zyzzogeton");
  await expect(hm.getByTestId("search-empty")).toContainText("Nothing matched “Zyzzogeton”");
  await expect(hm.getByTestId("search-empty")).toContainText(
    "Search looks at names, email addresses, notes and document text. Photos and some scans can't be searched.",
  );

  // E02-REQ-43, E02-UX-95: Chad gets the same results and snippets.
  await chad.goto("/roles");
  await headerSearch(chad, WORD);
  const chadResults = await resultsOf(chad);
  await hm.goto(`/search?q=${WORD}`);
  expect(chadResults).toEqual(await resultsOf(hm));
  expect(chadResults).toHaveLength(2);

  // Every search was recorded without its words.
  const events = await pool.query(`SELECT details::text AS d FROM audit_event WHERE action = 'candidate.searched'`);
  expect(events.rows.length).toBeGreaterThan(before);
  for (const e of events.rows) expect(e.d.toLowerCase()).not.toContain(WORD.toLowerCase());

  await hmContext.close();
  await chadContext.close();
  await pool.end();
});
