import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_BASE_URL, E2E_DATABASE_URL, E2E_FILE_STORE_DIR } from "../../playwright.config";
import { hostileWord } from "../fixtures/word-hostile";
import { damagedWord, lockedWord, oversizedWord, plainResume, twoColumnResume } from "../fixtures/word-resumes";
import { openTab } from "./profile-tabs";
import { signInToRoles } from "./sign-in-by-link";

const HM_EMAIL = "wanda.manager@example.org";
const SHOTS = "_bmad-output/initiative-hiring-dashboard/ux-word-resumes-2026-12";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const CANNOT = "This Word file can't be shown here. Download it to read it.";
const NOTE = "Word files can look a little different here. Download it to see it exactly.";

const file = (name: string, bytes: Uint8Array) => ({ name, mimeType: WORD, buffer: Buffer.from(bytes) });
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
/** The frame shows only once the file is drawn. */
const drawn = (page: Page) => expect(page.locator('[data-testid="word-frame"]:visible').first()).toBeVisible();
const words = (page: Page, testId: string) => page.getByTestId(testId).frameLocator('[data-testid="word-frame"]').locator("body");

async function addCandidate(page: Page, roleUrl: string, name: string, resume: ReturnType<typeof file>) {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const add = page.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Resume").setInputFiles(resume);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  return page.url();
}

/** Every script file the page has fetched that holds the Word drawing code. */
function watchDrawingCode(page: Page) {
  const found: string[] = [];
  page.on("response", async (response) => {
    if (!response.url().includes("/_next/") || !response.url().endsWith(".js")) return;
    const code = await response.text().catch(() => "");
    if (code.includes("docxjs")) found.push(response.url());
  });
  return found;
}

test("a Word resume opens in the portal, runs nothing and asks no other site", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();

  // The first link request creates the admin while there are no users (E01-REQ-07).
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a code" }).click();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await setup.close();
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Wanda Manager', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), HM_EMAIL],
  );
  await signInToRoles(page, HM_EMAIL);
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill("Word Resume Director");
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");

  // The drawing code is not on pages that open no Word file.
  const drawingCode = watchDrawingCode(page);
  await page.goto(roleUrl);
  await page.waitForLoadState("networkidle");
  expect(drawingCode).toEqual([]);

  const jordan = await addCandidate(page, roleUrl, "Jordan Sample", file("Jordan Sample resume.docx", plainResume()));
  const overview = page.getByTestId("overview-document");
  await expect(words(page, "overview-document")).toContainText("Worship Director, Example Valley Church");
  await expect(overview).toContainText(NOTE);
  await drawn(page);
  await overview.evaluate((card) => card.scrollIntoView());
  expect(drawingCode.length).toBeGreaterThan(0);
  await shot(page, "built-profile");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "built-dark");
  await page.emulateMedia({ colorScheme: "light" });

  const riley = await addCandidate(page, roleUrl, "Riley Placeholder", file("Riley Placeholder resume.docx", twoColumnResume()));
  await overview.getByRole("button", { name: "Open" }).click();
  const viewer = page.getByTestId("document-viewer");
  await expect(words(page, "document-viewer")).toContainText("Started a monthly training night");
  await drawn(page);
  await shot(page, "built-two-columns");

  // On a phone: fits the width, no sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => words(page, "document-viewer").evaluate((body) => body.classList.contains("narrow"))).toBe(true);
  const sideways = () =>
    words(page, "document-viewer").evaluate((body) => {
      const view = body.ownerDocument.documentElement;
      const widest = Math.max(...Array.from(body.querySelectorAll("p, table, img"), (e) => e.getBoundingClientRect().right));
      return Math.round(Math.max(view.scrollWidth, widest) - view.clientWidth);
    });
  expect(await sideways()).toBeLessThanOrEqual(0);
  await drawn(page);
  await shot(page, "built-phone");
  await page.keyboard.press("Escape");

  // Review, from 760px, in the page.
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto(`${roleUrl}/review`);
  await expect(words(page, "review-resume")).toContainText(/Sample|Placeholder/);
  await drawn(page);
  await shot(page, "built-review");

  // A hostile file: nothing runs and nothing is asked of any other site.
  await page.setViewportSize({ width: 1440, height: 900 });
  const requests: string[] = [];
  const dialogs: string[] = [];
  context.on("request", (request) => void requests.push(request.url()));
  context.on("dialog", (dialog) => (dialogs.push(dialog.message()), void dialog.dismiss()));
  await addCandidate(page, roleUrl, "Harper Unsafe", file("Harper resume.docx", hostileWord()));
  const body = words(page, "overview-document");
  await expect(body).toContainText("Harper Unsafe");
  await expect(body).toContainText("MOVED-HERE");
  await expect(body).toContainText("kept row");
  for (const hidden of ["TRACKED-DELETED", "MOVED-AWAY", "DELETED-ROW", "SECRET-COMMENT"]) await expect(body).not.toContainText(hidden);
  // Text that looks like code is only text.
  await expect(body).toContainText('<script>alert("text")</script>');
  const unsafe = await body.evaluate((element) => {
    const page = element.ownerDocument;
    return {
      elements: page.querySelectorAll("script, iframe, object, embed, form, base, link, meta[http-equiv=refresh]").length,
      handlers: Array.from(page.querySelectorAll("*")).filter((e) => Array.from(e.attributes).some((a) => a.name.startsWith("on"))).length,
      links: Array.from(page.querySelectorAll("a"), (a) => [a.getAttribute("href"), a.target, a.rel].join(" ")),
    };
  });
  expect(unsafe).toEqual({
    elements: 0,
    handlers: 0,
    links: ["https://example.org/portfolio _blank noopener noreferrer", "mailto:harper@example.org _blank noopener noreferrer"],
  });
  await expect(page.getByTestId("word-frame")).toHaveAttribute("sandbox", "allow-same-origin allow-popups allow-popups-to-escape-sandbox");
  const frame = page.frameLocator('[data-testid="word-frame"]');
  for (const text of ["a script link", "a data link", "a file link"]) await frame.getByText(text).click();
  await page.waitForTimeout(1500);
  expect(dialogs).toEqual([]);
  expect(context.pages()).toHaveLength(1);
  const elsewhere = () => requests.filter((url) => !url.startsWith(E2E_BASE_URL) && !url.startsWith("data:"));
  expect(requests.length).toBeGreaterThan(0);
  expect(elsewhere()).toEqual([]);

  // The content policy holds by itself: a picture put in the frame by hand is stopped by it, never sent.
  const stopped = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/by-hand.png"));
  await body.evaluate((element) => {
    const picture = element.ownerDocument.createElement("img");
    picture.src = "http://remote.example.invalid/by-hand.png";
    element.append(picture);
  });
  expect((await stopped).failure()?.errorText).toBe("csp");

  // Damaged, locked with a password, too large once unpacked: the words and Download. An upload refuses a locked file
  // already, so the stored file is swapped to stand for one that arrived another way.
  await page.goto(jordan);
  await openTab(page, "Application");
  const card = page.getByTestId("documents-card");
  const bad = { damaged: damagedWord(), locked: lockedWord(), oversized: oversizedWord() };
  for (const [name, bytes] of Object.entries(bad)) {
    await card.getByTestId("document-file-input").setInputFiles(file(`${name}.docx`, plainResume()));
    await expect(card.getByRole("button", { name: `${name}.docx`, exact: true })).toBeVisible();
    const stored = await pool.query(`SELECT storage_key FROM document WHERE file_name = $1`, [`${name}.docx`]);
    const path = `${E2E_FILE_STORE_DIR}/${stored.rows[0].storage_key}`;
    await readFile(path);
    await writeFile(path, bytes);
    await card.getByRole("button", { name: `${name}.docx`, exact: true }).click();
    await expect(viewer.getByRole("alert")).toContainText(CANNOT);
    await expect(viewer.getByRole("alert").getByRole("button", { name: "Download" })).toBeVisible();
    if (name === "locked") await shot(page, "built-cannot-show");
    await page.keyboard.press("Escape");
  }

  // Opening is logged as for a PDF.
  const logged = await pool.query(`SELECT 1 FROM audit_event WHERE action = 'document.previewed' AND details->>'mediaType' = $1`, [WORD]);
  expect(logged.rowCount).toBeGreaterThan(0);
  expect(riley).not.toBe(jordan);
  await context.close();
  await pool.end();
});
