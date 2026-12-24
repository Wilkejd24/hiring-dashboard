import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { openTab } from "./profile-tabs";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "dora.manager@example.org";
const HM_NAME = "Dora Manager";
const IAN_EMAIL = "ian.interviewer@example.org";
const IAN_NAME = "Ian Interviewer";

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

const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`);
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("word/document.xml")]);
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64)]);
// A 1x1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const FIXTURES = ".data/e2e-fixtures";

/** Files on disk: a 60 MB file is too big to hand to the browser as a buffer (and is never uploaded). */
async function fixtures(files: Record<string, Buffer>, big: string): Promise<string[]> {
  await mkdir(FIXTURES, { recursive: true });
  const paths: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    await writeFile(`${FIXTURES}/${name}`, content);
    paths.push(`${FIXTURES}/${name}`);
  }
  const handle = await open(`${FIXTURES}/${big}`, "w");
  await handle.truncate(60 * 1024 * 1024);
  await handle.close();
  return [...paths.slice(0, 3), `${FIXTURES}/${big}`, ...paths.slice(3)];
}

const BUCKET_OR_HOST = /r2\.cloudflarestorage|r2\.dev|hiring-dashboard-documents/;

test("every document in the profile: resume on add, mixed upload, viewer, download, remove and count; interviewer limits", async ({ browser }) => {
  test.setTimeout(240_000);

  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // The first link request creates the admin (E01-REQ-07) only while there are no users;
  // request one (without opening it) before adding users, as the roles spec does.
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await addUser(pool, HM_EMAIL, HM_NAME, "hiring_manager");
  await addUser(pool, IAN_EMAIL, IAN_NAME, "interviewer");

  const hmContext = await browser.newContext({ acceptDownloads: true });
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);

  // An open role.
  await hm.getByRole("button", { name: "+ New role" }).click();
  const newRole = hm.getByTestId("new-role-dialog");
  await newRole.getByLabel("Title").fill("Documents Worship Leader");
  await newRole.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);

  // E02-REQ-11, 20: a .exe renamed .pdf passes the browser's pre-check; the server refuses it on the resume field and saves nothing.
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const fake = hm.getByTestId("add-candidate-dialog");
  await fake.getByLabel("Name").fill("Jo Fake");
  await fake.getByLabel("Resume").setInputFiles({ name: "Jo resume.pdf", mimeType: "application/pdf", buffer: EXE });
  await fake.getByRole("button", { name: "Add candidate" }).click();
  await expect(fake.getByRole("alert")).toContainText("The file isn't really a PDF.");
  await expect(fake.getByLabel("Resume")).toHaveAttribute("aria-invalid", "true");
  // Choosing another file hides the server's refusal until the next submit.
  await fake.getByLabel("Resume").setInputFiles({ name: "Jo resume.pdf", mimeType: "application/pdf", buffer: pdf("jo") });
  await expect(fake.getByRole("alert")).toHaveCount(0);
  await fake.getByRole("button", { name: "Cancel" }).click();
  await hm.reload();
  await expect(hm.getByTestId("no-candidates")).toBeVisible();
  expect((await pool.query(`SELECT 1 FROM person WHERE name = 'Jo Fake'`)).rowCount).toBe(0);

  // E02-REQ-11: a refused resume is a field error; a PDF resume becomes the first document.
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Sam Rivera");
  await add.getByLabel("Email address").fill("sam.docs@example.org");
  await add.getByLabel("Resume").setInputFiles({ name: "setup.exe", mimeType: "application/octet-stream", buffer: EXE });
  await expect(add.getByRole("alert")).toContainText("Not a PDF, Word, OpenDocument, text, JPEG or PNG file.");
  await expect(add.getByRole("button", { name: "Add candidate" })).toBeDisabled();
  await add.getByLabel("Resume").setInputFiles({ name: "Resume.pdf", mimeType: "application/pdf", buffer: pdf("resume") });
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  const samUrl = hm.url();
  // E07-REQ-113, 114: at 1440px the Overview has a side panel and shows the PDF resume inline; below 1100px only Open.
  await hm.setViewportSize({ width: 1440, height: 900 });
  await expect(hm.getByTestId("profile-contact-line")).toContainText("sam.docs@example.org");
  await expect(hm.getByTestId("side-applied")).toContainText("0 days ago");
  const frame = hm.getByTestId("overview-pdf-frame");
  await expect(frame).toBeVisible();
  expect((await frame.boundingBox())!.height).toBeGreaterThanOrEqual(640);
  await expect(hm.getByTestId("overview-document").getByRole("button", { name: "Open" })).toBeVisible();
  await hm.setViewportSize({ width: 1000, height: 800 });
  await expect(frame).toBeHidden();
  await hm.setViewportSize({ width: 1280, height: 720 });
  await openTab(hm, "Application");
  const card = hm.getByTestId("documents-card");
  await expect(card.getByTestId("document-row")).toHaveCount(1);
  await expect(card.getByTestId("document-row").first()).toContainText("Resume.pdf");

  // E02-REQ-16, 17, 20, 60: a mixed upload: three attach, one error names the three refused files.
  await card.getByTestId("document-file-input").setInputFiles(
    await fixtures(
      { "Cover letter.docx": DOCX, "Reference.pdf": pdf("reference"), "Certificate.png": PNG, "setup.exe": EXE, "Fake.pdf": EXE },
      "Interview video.mov",
    ),
  );
  await expect(card.getByTestId("document-row")).toHaveCount(4);
  await expect(card.getByTestId("upload-row")).toHaveCount(0);
  await expect(card.getByTestId("documents-heading")).toHaveText("Documents · 4");
  const refused = card.getByTestId("refused-files");
  await expect(refused).toContainText("3 files weren't attached:");
  await expect(refused).toContainText("Interview video.mov: Larger than the 25 MB limit.");
  await expect(refused).toContainText("setup.exe: Not a PDF, Word, OpenDocument, text, JPEG or PNG file.");
  await expect(refused).toContainText("Fake.pdf: The file isn't really a PDF.");
  await expect(hm.getByText("3 documents uploaded")).toBeVisible();
  await refused.getByRole("button", { name: "Dismiss" }).click();
  await expect(refused).toHaveCount(0);

  // E02-REQ-18: the viewer: a PDF in a frame, Word without preview, an image; arrow keys and Esc.
  await card.getByRole("button", { name: "Resume.pdf", exact: true }).click();
  const viewer = hm.getByTestId("document-viewer");
  await expect(viewer).toBeVisible();
  await expect(viewer.getByTestId("viewer-position")).toContainText("1 of 4 · Sam Rivera");
  await expect(viewer.getByTestId("viewer-pdf")).toHaveAttribute("src", /^\/files\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  // The PDF frame's response: an inline PDF with no CSP sandbox (it blocks PDF viewers in some browsers), still private.
  const pdfFrame = await hm.request.get((await viewer.getByTestId("viewer-pdf").getAttribute("src"))!);
  expect(pdfFrame.status()).toBe(200);
  expect(pdfFrame.headers()).toMatchObject({ "content-type": "application/pdf", "x-content-type-options": "nosniff", "cache-control": "private, no-store" });
  expect(pdfFrame.headers()["content-disposition"]).toMatch(/^inline; /);
  expect(pdfFrame.headers()["content-security-policy"]).toBeUndefined();
  // Closing it asks for no file again: each opening is logged as someone viewing it (story 19.14's leaving copies).
  const askedAgain: string[] = [];
  const noteFile = (r: { url(): string }) => void (new URL(r.url()).pathname.startsWith("/files/") && askedAgain.push(r.url()));
  await hm.waitForLoadState("networkidle");
  hm.on("request", noteFile);
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await hm.waitForTimeout(400);
  expect(askedAgain).toEqual([]);
  hm.off("request", noteFile);
  await card.getByRole("button", { name: "Resume.pdf", exact: true }).click();
  await hm.keyboard.press("ArrowRight");
  await expect(viewer.getByTestId("viewer-position")).toContainText("2 of 4");
  await expect(viewer.getByTestId("viewer-no-preview")).toContainText("Preview isn't available for this file type.");
  await hm.keyboard.press("ArrowRight");
  await hm.keyboard.press("ArrowRight");
  await expect(viewer.getByTestId("viewer-position")).toContainText("4 of 4");
  const image = viewer.getByTestId("viewer-image");
  await expect(image).toHaveAttribute("src", /^\/files\//);
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
  hm.on("request", noteFile);
  await hm.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Certificate.png", exact: true })).toBeFocused();
  await hm.waitForTimeout(400);
  expect(askedAgain).toEqual([]);
  hm.off("request", noteFile);

  // E02-REQ-19: Download starts at once from a short-lived link; the page never shows it.
  const [download] = await Promise.all([hm.waitForEvent("download"), card.getByRole("button", { name: "Download Cover letter.docx" }).click()]);
  expect(download.suggestedFilename()).toBe("Cover letter.docx");
  expect(download.url()).toMatch(new RegExp(`^${E2E_BASE_URL}/files/`));
  expect(await hm.content()).not.toMatch(/\/files\//);
  expect(await hm.content()).not.toMatch(BUCKET_OR_HOST);

  // E02-REQ-53, 61: remove a duplicate resume; the role list's count drops.
  await card.getByTestId("document-file-input").setInputFiles([{ name: "Resume copy.pdf", mimeType: "application/pdf", buffer: pdf("resume") }]);
  await expect(card.getByTestId("document-row")).toHaveCount(5);
  await hm.goto(roleUrl);
  const samRow = hm.getByTestId("candidate-row").filter({ hasText: "Sam Rivera" });
  await expect(samRow.getByTestId("document-count")).toHaveText("5");
  await hm.goto(`${samUrl}?tab=application`);
  await card.getByRole("button", { name: "Remove Resume copy.pdf" }).click();
  const remove = hm.getByTestId("remove-document-dialog");
  await expect(remove.getByRole("heading", { name: "Remove Resume copy.pdf?" })).toBeVisible();
  await expect(remove).toContainText("It disappears from Sam's profile and the document count. The church keeps a copy for its records");
  await remove.getByRole("button", { name: "Remove" }).click();
  await expect(card.getByTestId("document-row")).toHaveCount(4);
  await expect(card.getByRole("button", { name: "Resume copy.pdf" })).toHaveCount(0);
  // E02-REQ-32 (checked by the second of 2.2 and 2.3 to merge): uploads and removals reach the profile history.
  await openTab(hm, "Activity");
  const history = hm.getByTestId("activity");
  await expect(history).toContainText("uploaded Resume copy.pdf");
  await expect(history).toContainText("removed Resume copy.pdf");
  await hm.goto(roleUrl);
  await expect(samRow.getByTestId("document-count")).toHaveText("4");
  expect(await hm.content()).not.toMatch(BUCKET_OR_HOST);

  // Replace: choose a file, confirm; the new one takes its place and history says so.
  await hm.goto(`${samUrl}?tab=application`);
  const [chooser] = await Promise.all([hm.waitForEvent("filechooser"), card.getByRole("button", { name: "Replace Reference.pdf" }).click()]);
  await chooser.setFiles({ name: "Reference v2.pdf", mimeType: "application/pdf", buffer: pdf("reference two") });
  const replace = hm.getByTestId("replace-document-dialog");
  await expect(replace.getByRole("heading", { name: "Replace Reference.pdf?" })).toBeVisible();
  await replace.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(card.getByRole("button", { name: "Reference v2.pdf", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Reference.pdf", exact: true })).toHaveCount(0);
  await expect(card.getByTestId("document-row")).toHaveCount(4);
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText("replaced Reference.pdf with Reference v2.pdf");
  await openTab(hm, "Overview");
  await expect(hm.getByTestId("overview-document").getByRole("button", { name: /^Replace/ })).toBeVisible();
  await hm.goto(roleUrl);

  // E02-REQ-40: adding Sam again with a resume opens Sam's profile; the resume is not attached, and the notice says so.
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const again = hm.getByTestId("add-candidate-dialog");
  await again.getByLabel("Name").fill("Sam R.");
  await again.getByLabel("Email address").fill("sam.docs@example.org");
  await again.getByLabel("Resume").setInputFiles({ name: "Resume v2.pdf", mimeType: "application/pdf", buffer: pdf("v2") });
  await again.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm).toHaveURL(/\?notice=duplicate&resume=not_attached$/);
  await expect(hm.getByTestId("duplicate-notice")).toHaveText(
    "Sam Rivera already has an application for Documents Worship Leader. The resume wasn't attached. Upload it below if you still need it.",
  );
  await openTab(hm, "Application");
  await expect(card.getByTestId("document-row")).toHaveCount(4);
  await expect(card.getByRole("button", { name: "Resume v2.pdf" })).toHaveCount(0);

  // E02-REQ-43: the interviewer sees no upload or remove controls, downloads, and is refused (recorded) through the route.
  const ianContext = await browser.newContext({ acceptDownloads: true });
  const ian = await ianContext.newPage();
  await signIn(ian, IAN_EMAIL);
  await ian.goto(`${samUrl}?tab=application`);
  const ianCard = ian.getByTestId("documents-card");
  await expect(ianCard.getByTestId("document-row")).toHaveCount(4);
  await expect(ianCard.getByRole("button", { name: "Upload" })).toHaveCount(0);
  await expect(ianCard.getByTestId("drop-target")).toHaveCount(0);
  await expect(ianCard.getByRole("button", { name: /^(Remove|Replace)/ })).toHaveCount(0);
  const [ianDownload] = await Promise.all([ian.waitForEvent("download"), ianCard.getByRole("button", { name: "Download Reference v2.pdf" }).click()]);
  expect(ianDownload.suggestedFilename()).toBe("Reference v2.pdf");
  const applicationId = samUrl.split("/").pop()!;
  const attempt = await ian.request.post(`/applications/${applicationId}/documents`, {
    headers: { origin: E2E_BASE_URL },
    multipart: { file: { name: "Note.pdf", mimeType: "application/pdf", buffer: pdf("note") } },
  });
  expect(attempt.status()).toBe(403);
  expect(await attempt.json()).toEqual({ ok: false, error: { code: "forbidden", message: "Only the hiring manager can do that." } });

  // Erase for good: admins only, on a removed file.
  await expect(ianCard.getByTestId("removed-files")).toHaveCount(0);
  await hm.goto(`${samUrl}?tab=application`);
  await expect(card.getByTestId("removed-files")).toHaveCount(0);
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto(`${samUrl}?tab=application`);
  const adminCard = admin.getByTestId("documents-card");
  await adminCard.getByTestId("removed-files").locator("summary").click();
  await expect(adminCard.getByTestId("removed-file-row")).toHaveCount(2);
  await adminCard.getByRole("button", { name: "Erase Resume copy.pdf for good" }).click();
  const erase = admin.getByTestId("erase-document-dialog");
  await expect(erase).toContainText("The file and its text are deleted from Sam Rivera's records. This can't be undone.");
  await erase.getByRole("button", { name: "Erase for good" }).click();
  await expect(adminCard.getByTestId("removed-file-row")).toHaveCount(1);
  await openTab(admin, "Activity");
  await expect(admin.getByTestId("activity")).toContainText("erased a document for good");
  await expect(admin.getByTestId("activity")).not.toContainText("Resume copy.pdf");
  await adminContext.close();

  // E02-REQ-42: the access log holds each step; the interviewer's refusal is recorded.
  const { rows } = await pool.query<{ action: string; outcome: string; email: string }>(
    `SELECT a.action, a.outcome, u.email FROM audit_event a JOIN "user" u ON u.id = a.actor_user_id
     WHERE u.email IN ($1, $2) AND a.action LIKE 'document.%' ORDER BY a.occurred_at`,
    [HM_EMAIL, IAN_EMAIL],
  );
  const hmActions = rows.filter((r) => r.email === HM_EMAIL).map((r) => `${r.action}:${r.outcome}`);
  expect(hmActions.filter((a) => a === "document.uploaded:allowed")).toHaveLength(5); // the replacement is document.replaced; the duplicate's resume and Jo's fake were never stored
  expect(hmActions).toEqual(expect.arrayContaining(["document.previewed:allowed", "document.downloaded:allowed", "document.removed:allowed", "document.replaced:allowed"]));
  const ianActions = rows.filter((r) => r.email === IAN_EMAIL).map((r) => `${r.action}:${r.outcome}`);
  expect(ianActions).toEqual(["document.downloaded:allowed", "document.uploaded:refused"]);
  const { rows: details } = await pool.query<{ details: string }>(`SELECT details::text FROM audit_event WHERE action LIKE 'document.%'`);
  for (const d of details) expect(d.details).not.toMatch(/\.pdf|\.docx|\.png|Resume|Sam/);
  await pool.end();

  await ianContext.close();
  await hmContext.close();
});
