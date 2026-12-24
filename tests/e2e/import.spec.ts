import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { DRIVE_CSV_NAME, DRIVE_ZIP_NAME, driveCsv, driveZip } from "../fixtures/drive-folder";
import { openTab } from "./profile-tabs";

/**
 * Story 2.4: bring hires under way into a role from the Assist AI export and
 * the Drive folder ZIP (synthetic copies, tests/fixtures/drive-folder.ts).
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "ines.import@example.org";
const IVY_EMAIL = "ivy.interviewer@example.org";
const ROLE = "Engagement and Resources Director";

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

/** Story 2.6 type rules on whatever the page shows now (sans, sentence case, ≥12px, semibold under 14px). */
async function typeViolations(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "OPTION"]);
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      if (skip.has(el.tagName) || el.offsetParent === null) continue;
      const own = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
      if (!own) continue;
      const s = getComputedStyle(el);
      const size = parseFloat(s.fontSize);
      const inBrand = el.closest(".brand-headline") !== null;
      const text = (el.textContent ?? "").trim().slice(0, 40);
      if (!s.fontFamily.startsWith("-apple-system")) out.push(`sans: ${text}`);
      if (s.textTransform === "uppercase" && !inBrand) out.push(`uppercase: ${text}`);
      if (s.letterSpacing !== "normal" && parseFloat(s.letterSpacing) > 0.01 * size + 0.001) out.push(`spacing: ${text}`);
      if (s.fontStyle === "italic") out.push(`italic: ${text}`);
      if (size < 12) out.push(`size: ${text}`);
      if (size < 14 && Number(s.fontWeight) < 600) out.push(`weight: ${text} ${s.fontSize} ${s.fontWeight}`);
    }
    return out;
  });
}

const STAGE_MATCHES: Record<string, string> = {
  New: "Applied",
  Screened: "Applied",
  "Questionnaire sent": "Interview",
  "Questionnaire received": "Interview",
  "Video intro sent": "Committee review",
  "First interview": "Interview",
  Closed: "Applied",
};

test("import hires under way: match stages and outcomes, review ratings, dates and files, hand-assign a file, confirm; a second import skips duplicates", async ({ browser }) => {
  test.setTimeout(300_000);

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await addUser(pool, HM_EMAIL, "Ines Import", "hiring_manager");
  await addUser(pool, IVY_EMAIL, "Ivy Interviewer", "interviewer");

  const hmContext = await browser.newContext({ acceptDownloads: true });
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);

  // An open role with no candidates: the empty state offers Import CSV.
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  await expect(hm.getByTestId("no-candidates")).toContainText("import a CSV");
  await hm.getByTestId("no-candidates").getByRole("link", { name: "Import CSV" }).click();
  await expect(hm).toHaveURL(`${roleUrl}/import`);
  await expect(hm.getByRole("heading", { level: 1 })).toHaveText("Import candidates");

  // Import columns: listed and downloadable as a CSV header.
  const columns = hm.getByTestId("import-columns");
  for (const c of ["name", "email address", "phone", "source", "stage", "outcome", "decision date", "screening sort"]) {
    await expect(columns.getByRole("listitem").filter({ hasText: new RegExp(`^${c}$`) })).toHaveCount(1);
  }
  const [download] = await Promise.all([hm.waitForEvent("download"), hm.getByTestId("download-columns").click()]);
  expect(download.suggestedFilename()).toBe("import-columns.csv");
  expect(await readFile((await download.path())!, "utf8")).toBe("name,email address,phone,source,stage,outcome,decision date,screening sort\r\n");
  expect(await typeViolations(hm)).toEqual([]);

  // E02-UX-80: not a CSV.
  await hm.getByTestId("csv-input").setInputFiles({ name: "candidates.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from([0x50, 0x4b, 3, 4, 0, 0]) });
  await expect(hm.getByTestId("csv-error")).toHaveText("“candidates.xlsx” isn't a CSV file. Export as CSV and try again.");
  await expect(hm.getByTestId("import-next")).toBeDisabled();

  // Step 1: the export and the Drive folder ZIP.
  await hm.getByTestId("csv-input").setInputFiles({ name: DRIVE_CSV_NAME, mimeType: "text/csv", buffer: Buffer.from(driveCsv()) });
  await expect(hm.getByTestId("csv-chosen")).toContainText("38 rows");
  // The ZIP is optional: a ZIP error can be cleared to go on without one.
  await hm.getByTestId("zip-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(hm.getByTestId("zip-error")).toContainText("isn't a ZIP file");
  await expect(hm.getByTestId("import-next")).toBeDisabled();
  await hm.getByTestId("zip-error-clear").click();
  await expect(hm.getByTestId("zip-error")).toHaveCount(0);
  await expect(hm.getByTestId("import-next")).toBeEnabled();
  await hm.getByTestId("zip-input").setInputFiles({ name: DRIVE_ZIP_NAME, mimeType: "application/zip", buffer: Buffer.from(driveZip()) });
  await expect(hm.getByTestId("zip-chosen")).toContainText("64 files");
  await hm.getByTestId("import-next").click();

  // Step 2: stages start empty (no exact names); Declined is pre-selected.
  const stages = hm.getByTestId("match-stages");
  await expect(stages.getByTestId("stage-match-row")).toHaveCount(7);
  await expect(hm.getByTestId("import-next")).toBeDisabled();
  for (const [inFile, stage] of Object.entries(STAGE_MATCHES)) {
    await hm.getByLabel(`Stage in this role for “${inFile}”`).selectOption({ label: stage });
  }
  await expect(hm.getByLabel("Outcome for “Declined”")).toHaveValue("declined");
  expect(await typeViolations(hm)).toEqual([]);
  await hm.getByTestId("import-next").click();

  // Step 3: rows, ratings, dates; files matched, to assign, skipped.
  await expect(hm.getByTestId("chip-create")).toContainText("38");
  await expect(hm.getByTestId("chip-linked")).toContainText("0");
  const sam = hm.getByTestId("review-row").filter({ hasText: "Sam Rivera" });
  await expect(sam.getByTestId("review-rating")).toHaveText("Strong");
  await expect(sam).toContainText("sam.rivera@example.net");
  const declinedWithDate = hm.getByTestId("review-row").filter({ hasText: "Declined" }).filter({ has: hm.getByTestId("review-date").filter({ hasText: /2025/ }) });
  await expect(declinedWithDate.first()).toBeVisible();
  await expect(hm.getByTestId("review-row").filter({ hasText: "Declined" }).getByTestId("review-date").filter({ hasText: "Import day" }).first()).toBeVisible();
  await expect(hm.getByTestId("matched-file")).toHaveCount(61);
  await expect(hm.getByTestId("unmatched-file")).toHaveCount(3);
  const marinaPage = hm.getByLabel("Attach marina-hartwell-original-application.HTML to");
  await expect(marinaPage).toHaveValue("");
  await expect(marinaPage.locator("option").first()).toHaveText("Leave out");
  await marinaPage.selectOption({ label: "Marina Solis-Hartwell (row 3)" });
  expect(await typeViolations(hm)).toEqual([]);

  // Back keeps the choices.
  await hm.getByRole("button", { name: "Back" }).click();
  await expect(hm.getByLabel("Stage in this role for “Video intro sent”")).toHaveValue(/[0-9a-f-]{36}/);
  await hm.getByTestId("import-next").click();
  await expect(hm.getByLabel("Attach marina-hartwell-original-application.HTML to")).not.toHaveValue("");

  // Confirm → step 4.
  await hm.getByRole("button", { name: "Import 38 candidates" }).click();
  const done = hm.getByTestId("import-done");
  await expect(done).toContainText(`38 candidates imported into ${ROLE}, marked Imported. 0 rows skipped.`);
  await expect(done.getByTestId("import-done-files")).toHaveText("62 files attached · 0 skipped · 2 left out");
  await done.getByRole("link", { name: "See imported candidates" }).click();
  await expect(hm).toHaveURL(roleUrl);
  await hm.getByTestId("showing-summary").click();
  await hm.getByTestId("stage-chip").filter({ hasText: "All" }).click();
  await expect(hm.getByTestId("candidate-row")).toHaveCount(38);
  // E07-REQ-02: the list shows the source text, not the origin badge.
  await expect(hm.getByTestId("origin-badge")).toHaveCount(0);

  // Marina's profile holds her résumé and her Indeed page as text.
  await hm.getByRole("link", { name: "Marina Solis-Hartwell" }).click();
  await openTab(hm, "Application");
  await expect(hm.getByTestId("document-row")).toHaveCount(2);
  await expect(hm.getByTestId("documents-card")).toContainText("Solis-Hartwell, Marina - Resume.pdf");
  await expect(hm.getByTestId("documents-card")).toContainText("marina-hartwell-original-application (Indeed application).txt");
  await expect(hm.getByTestId("rating-select")).toHaveValue("maybe");

  // An .odt is Download only and Not searchable.
  await hm.goto(roleUrl + "?chip=all");
  const odtOwner = await pool.query<{ name: string }>(
    `select p.name from document d join person p on p.id = d.person_id where d.media_type = 'application/vnd.oasis.opendocument.text' limit 1`,
  );
  await hm.getByRole("link", { name: odtOwner.rows[0].name }).click();
  await openTab(hm, "Application");
  const odtRow = hm.getByTestId("document-row").filter({ hasText: ".odt" });
  await expect(odtRow.getByTestId("not-searchable")).toBeVisible();
  await odtRow.getByTestId("not-searchable").focus();
  await expect(hm.getByRole("tooltip")).toHaveText("We couldn't read text in this file, so search won't find words in it.");

  // A second import of the same person is skipped as a duplicate.
  await hm.goto(`${roleUrl}/import`);
  await hm.getByTestId("csv-input").setInputFiles({
    name: "again.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,email address\nSam Rivera,sam.rivera@example.net\n"),
  });
  await hm.getByTestId("import-next").click();
  await hm.getByTestId("chip-skipped").click();
  await expect(hm.getByTestId("review-row").filter({ hasText: "Sam Rivera" }).getByTestId("review-note")).toHaveText("Skipped: already in this role");
  await expect(hm.getByTestId("confirm-import")).toBeDisabled();
  await hm.getByTestId("cancel-import").click();
  await expect(hm).toHaveURL(roleUrl);

  // F-R1: a confirm that gets no answer may have saved: the wizard says so, links the candidate list and stays on Review.
  await hm.goto(`${roleUrl}/import`);
  await hm.getByTestId("csv-input").setInputFiles({
    name: "lost-answer.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,email address\nNora Lost,nora.lost@example.net\n"),
  });
  await hm.getByTestId("import-next").click();
  await expect(hm.getByTestId("chip-create")).toContainText("1");
  await hm.route(/\/imports\/[0-9a-f-]+\?step=confirm$/, (route) => route.abort("connectionreset"));
  await hm.getByRole("button", { name: "Import 1 candidate" }).click();
  const maySaved = hm.getByTestId("import-may-have-saved");
  await expect(maySaved).toContainText("The import may have saved. Check the role's candidate list before trying again.");
  await expect(hm.getByTestId("import-error")).not.toContainText("Couldn't reach the server");
  await expect(hm.getByTestId("confirm-import")).toBeVisible();
  await expect(hm.getByRole("listitem").filter({ hasText: "3 · Review" })).toHaveAttribute("aria-current", "step");
  expect(await typeViolations(hm)).toEqual([]);
  await hm.unroute(/\/imports\/[0-9a-f-]+\?step=confirm$/);
  await maySaved.getByRole("link", { name: "Go to the candidate list" }).click();
  await expect(hm).toHaveURL(roleUrl);
  await hm.getByTestId("showing-summary").click();
  await hm.getByTestId("stage-chip").filter({ hasText: "All" }).click();
  await expect(hm.getByTestId("candidate-row")).toHaveCount(38);
  await hmContext.close();

  // An interviewer sees no Import CSV and is refused the page.
  const ivyContext = await browser.newContext();
  const ivy = await ivyContext.newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(roleUrl);
  await expect(ivy.getByTestId("candidate-row").first()).toBeVisible();
  await expect(ivy.getByTestId("import-csv")).toHaveCount(0);
  await ivy.goto(`${roleUrl}/import`);
  await expect(ivy.getByTestId("refused")).toBeVisible();
  await ivyContext.close();

  const refused = await pool.query(`select 1 from audit_event where action = 'role.viewed' and outcome = 'refused' and details->>'permission' = 'candidate.import'`);
  expect(refused.rowCount).toBe(1);
  await pool.end();
});
