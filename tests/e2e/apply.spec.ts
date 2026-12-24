import { fillContact } from "./apply-contact";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE, E2E_SERVER_LOG } from "../../playwright.config";
import { openTab } from "./profile-tabs";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "petra.manager@example.org";
const HM_NAME = "Petra Manager";
const APPLICANT = { name: "Theodora Quackenbush", email: "theodora.quackenbush@example.org" };
const RESUME_NAME = "Quackenbush resume.pdf";
const FIXTURES = ".data/e2e-fixtures";

type Captured = { to: string; subject: string; text: string };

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

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}

/** E04-REQ-14: no horizontal scroll, and every visible control at least 44px tall. */
async function expectPhoneFriendly(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main a[href], main button, main input, main select, main textarea, header a[href]")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 1 && box.height > 0 && style.visibility !== "hidden" && !el.closest("[aria-hidden=true]") && (el as HTMLInputElement).type !== "hidden";
      })
      .filter((el) => el.getBoundingClientRect().height < 44)
      .map((el) => `${el.tagName} ${el.getAttribute("name") ?? el.textContent?.trim()} ${el.getBoundingClientRect().height}`),
  );
  expect(small).toEqual([]);
}

test("a phone applicant finds an open role on /jobs, applies with a resume, and the hiring manager sees them as Applied", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  // The first link request creates the admin only while there are no users.
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(
    `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), HM_NAME, HM_EMAIL],
  );

  // E04-REQ-01: the hiring manager writes the public description and turns online applications on.
  const hmContext = await browser.newContext();
  const hm = await hmContext.newPage();
  await signIn(hm, HM_EMAIL);
  const listedId = await createOpenRole(hm, "Apply Worship Leader");
  // Story 21: online applications live on the Application step (step 2) and save with Save and continue.
  await hm.goto(`/roles/${listedId}/setup?step=2`);
  const card = hm.getByTestId("online-applications");
  await expect(card.getByTestId("listing-status")).toContainText("Not listed");
  await card.getByLabel("Take applications online").check();
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(card.getByText("Write the public description before taking applications online.")).toBeVisible();
  // Long enough that a 360x360 screen can scroll the top Apply link out of view (checked below).
  const duties = Array.from({ length: 12 }, (_, i) => `Plan and lead service ${i + 1} with the volunteer team.`).join("\n");
  await card.getByLabel("Public description").fill(`Lead Sunday worship.\nPart time, 20 hours a week.\n${duties}`);
  await hm.getByRole("button", { name: "Save and continue" }).click();
  await expect(hm).toHaveURL(/step=3$/);
  await hm.goto(`/roles/${listedId}/setup?step=2`);
  await expect(hm.getByTestId("online-applications").getByTestId("listing-status")).toContainText("Listed on the public jobs page");
  const offlineId = await createOpenRole(hm, "Bookkeeper");

  // The applicant, on a 360px phone, signed out.
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const applicant = await phone.newPage();
  const jobs = await applicant.goto("/jobs");
  expect(jobs?.headers()["x-robots-tag"]).toBeUndefined(); // E12-REQ-10: the careers list may be indexed
  await expect(applicant.getByRole("heading", { name: "Join our team", level: 1 })).toBeVisible();
  await expect(applicant.getByTestId("job")).toHaveCount(1);
  await expect(applicant.getByTestId("job")).toContainText("Apply Worship Leader");
  await expect(applicant.getByTestId("job")).not.toContainText("Bookkeeper");
  await expectPhoneFriendly(applicant);

  // E04-REQ-03: an offline role's page says so and has no form.
  await applicant.goto(`/jobs/${offlineId}`);
  await expect(applicant.getByTestId("not-taking-applications")).toContainText("isn't taking applications");
  await expect(applicant.getByTestId("apply-form")).toHaveCount(0);

  await applicant.goto("/jobs");
  await applicant.getByRole("link", { name: /Apply Worship Leader/ }).click();
  await expect(applicant).toHaveURL(new RegExp(`/jobs/${listedId}$`));
  await expect(applicant.getByRole("heading", { name: "Apply Worship Leader", level: 1 })).toBeVisible();
  await expect(applicant.getByTestId("job-description")).toContainText("Part time, 20 hours a week.");
  await expectPhoneFriendly(applicant);

  // Story 15.1: the posting has no steps information; Apply opens the application on its own page.
  await expect(applicant.getByTestId("how-it-works")).toHaveCount(0);
  await expect(applicant.getByTestId("hiring-process")).toHaveCount(0);
  await expect(applicant.getByTestId("apply-form")).toHaveCount(0);
  const sticky = applicant.getByTestId("sticky-apply");
  await applicant.setViewportSize({ width: 360, height: 360 });
  // E11-REQ-09: the bar shows only once the "Apply for this job" link under the title has scrolled out of view.
  await applicant.evaluate(() => window.scrollTo(0, document.getElementById("apply-top")!.getBoundingClientRect().bottom + window.scrollY + 8));
  await expect(applicant.locator("#apply-top")).not.toBeInViewport();
  await expect(sticky).toBeVisible();
  await sticky.getByRole("link", { name: "Apply for this job" }).click();
  await expect(applicant).toHaveURL(new RegExp(`/jobs/${listedId}/apply$`));
  await expect(applicant.getByRole("heading", { name: "Apply Worship Leader", level: 1 })).toBeVisible();
  await expect(applicant.getByRole("link", { name: "Back to the job" })).toHaveAttribute("href", `/jobs/${listedId}`);
  await applicant.setViewportSize({ width: 360, height: 740 });
  // The sections in order, then the privacy notice before Submit; the sticky Submit bar on a phone.
  await expect(applicant.getByTestId("apply-form").locator("section h2, section legend").first()).toHaveText("Contact details");
  const submit = applicant.getByRole("button", { name: "Submit application" });
  const top = async (locator: ReturnType<Page["getByTestId"]>) => (await locator.boundingBox())!.y;
  expect(await top(applicant.getByTestId("apply-contact"))).toBeLessThan(await top(applicant.getByTestId("apply-files")));
  expect(await top(applicant.getByTestId("apply-files"))).toBeLessThan(await top(applicant.getByTestId("apply-assessments")));
  await expect(applicant.getByTestId("privacy-notice")).toContainText("one year");
  await expect(applicant.getByTestId("apply-submit-bar")).toBeInViewport();
  await expect(applicant.getByTestId("apply-submit-bar")).toHaveCSS("position", "sticky");
  const apply = await applicant.request.get(`/jobs/${listedId}/apply`);
  expect(apply.headers()["x-robots-tag"]).toBe("noindex, nofollow");

  // Story 15.1: phone and mailing address are required, checked in the browser's answer and on the server.
  await submit.click();
  await expect(applicant.getByTestId("error-summary")).toContainText("Enter a 10-digit phone number");
  await expect(applicant.getByTestId("error-summary")).toContainText("Enter your street address.");
  await expect(applicant.getByTestId("error-summary")).toContainText("Choose your state.");
  await expect(applicant.getByLabel("Phone")).toHaveAttribute("aria-invalid", "true");
  await expect(applicant.getByLabel("Phone")).toHaveAttribute("autocomplete", "tel");
  await expect(applicant.getByLabel("Street address")).toHaveAttribute("autocomplete", "address-line1");
  await expect(applicant.getByLabel("ZIP code")).toHaveAttribute("autocomplete", "postal-code");
  // Hiring manager, 2026-12-16: first and last name are separate and required.
  await expect(applicant.getByTestId("error-summary")).toContainText("Enter your first name.");
  await expect(applicant.getByTestId("error-summary")).toContainText("Enter your last name.");
  await expect(applicant.getByRole("textbox", { name: "First name", exact: true })).toHaveAttribute("autocomplete", "given-name");
  await expect(applicant.getByRole("textbox", { name: "Last name", exact: true })).toHaveAttribute("autocomplete", "family-name");

  // E04-REQ-06: a resume of the wrong type is refused in the browser, naming the file.
  await mkdir(FIXTURES, { recursive: true });
  await writeFile(`${FIXTURES}/notes.txt`, "plain text");
  await writeFile(`${FIXTURES}/${RESUME_NAME}`, Buffer.from("%PDF-1.4\n% resume\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"));
  await fillContact(applicant, APPLICANT.name, APPLICANT.email);
  await applicant.getByLabel("Resume").setInputFiles(`${FIXTURES}/notes.txt`);
  await submit.click();
  await expect(applicant.locator("#resume-error")).toHaveText('"notes.txt" isn\'t a PDF or Word file.');
  await expect(applicant.getByTestId("error-summary")).toContainText("There is 1 problem with your application"); // E11-REQ-10

  // E04-REQ-08, 11: a valid application.
  await applicant.getByLabel("Resume").setInputFiles(`${FIXTURES}/${RESUME_NAME}`);
  const beforeAck = (await emailsTo(APPLICANT.email)).length;
  await submit.click();
  await expect(applicant.getByTestId("apply-thanks")).toContainText("Thanks — check your email.");
  await expectPhoneFriendly(applicant);

  // Story 4.5 (E04-REQ-15, OKR-1): the acknowledgment arrives with the personal link.
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length, { timeout: 60_000 }).toBeGreaterThan(beforeAck);
  const ack = (await emailsTo(APPLICANT.email)).at(-1)!;
  expect(ack.subject).toBe("We received your application for Apply Worship Leader");
  expect(ack.text).toContain("Thank you for applying for Apply Worship Leader");
  expect(ack.text).not.toContain("Reply to this email"); // EMAIL_REPLY_TO is not set for e2e

  // Story 4.2 (E04-REQ-17..21): without the link's cookie, /my offers "Email me my link again".
  const expired = await applicant.goto("/my/expired");
  expect(expired?.headers()["cache-control"]).toContain("no-store");
  expect(expired?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(applicant.getByTestId("link-expired")).toBeVisible();
  await expectPhoneFriendly(applicant);
  await applicant.goto("/my");
  await expect(applicant.getByTestId("no-link")).toContainText("Open the link we emailed you, or ask for it again below.");
  await expectPhoneFriendly(applicant);
  const personalLink = ack.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  const token = personalLink.split("/").at(-1)!;
  const own = await applicant.goto(personalLink);
  await expect(applicant).toHaveURL(/\/my$/); // E04-REQ-21: the token left the address bar
  expect(applicant.url()).not.toContain(token);
  expect(own?.headers()["cache-control"]).toContain("private");
  expect(own?.headers()["cache-control"]).toContain("no-store");
  expect(own?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(applicant.getByTestId("applicant-role")).toHaveText("Apply Worship Leader");
  await expect(applicant.getByTestId("applicant-documents")).toContainText(RESUME_NAME);
  await expect(applicant.getByTestId("applicant-closed")).toHaveCount(0);
  // E04-REQ-20: no stage, rating, note, history or staff name.
  const ownText = await applicant.getByTestId("applicant-page").innerText();
  for (const hidden of [HM_NAME, "Rating", "Stage", "Note", "History"]) expect(ownText).not.toContain(hidden);
  await expectPhoneFriendly(applicant);
  // The cookie stays on /my only.
  const cookies = await phone.cookies();
  expect(cookies.find((c) => c.name === "hd_applicant")).toMatchObject({ path: "/my", httpOnly: true, sameSite: "Lax" });

  // The hiring manager sees the Applied candidate with the resume.
  // Story 9.1: the new application is "Not opened" on the roles home and the role list until the profile is opened.
  await hm.goto("/roles");
  await expect(hm.getByTestId("role-not-opened-count")).toHaveText("1 not opened");
  await hm.goto(`/roles/${listedId}`);
  await expect(hm.getByTestId("not-opened-marker")).toHaveText("Not opened");
  await hm.getByRole("link", { name: APPLICANT.name }).click();
  await expect(hm.getByTestId("origin-badge")).toHaveText("Applied");
  await hm.goto(`/roles/${listedId}`);
  await expect(hm.getByTestId("not-opened-marker")).toHaveCount(0);
  await hm.getByRole("link", { name: APPLICANT.name }).click();
  await expect(hm.getByTestId("profile-stage")).toHaveText("Applied");
  await openTab(hm, "Application");
  await expect(hm.getByTestId("documents-card")).toContainText(RESUME_NAME);
  // Story 15.1: the mailing address from the form, on the Application tab's Details card.
  await expect(hm.getByTestId("details-address")).toContainText("100 Example Street");
  await expect(hm.getByTestId("details-address")).toContainText("Springfield, IL 62701");
  await openTab(hm, "Activity");
  await expect(hm.getByTestId("activity")).toContainText(`Theodora applied`);
  await openTab(hm, "Application");

  // E04-REQ-20, INV-8 (story 4.6): a document the hiring manager uploads is not on the applicant's page.
  const staffDocs = hm.getByTestId("documents-card");
  await staffDocs.getByTestId("document-file-input").setInputFiles([
    { name: "Interview notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% notes\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n") },
  ]);
  await expect(staffDocs.getByTestId("document-row")).toHaveCount(2);
  await expect(staffDocs).toContainText("Interview notes.pdf");
  await applicant.reload();
  await expect(applicant.getByTestId("applicant-documents")).toContainText(RESUME_NAME);
  await expect(applicant.getByTestId("applicant-documents")).not.toContainText("Interview notes");
  expect(await applicant.getByTestId("applicant-page").innerText()).not.toContain("Interview notes");

  // E04-REQ-20: the hiring manager declines; the applicant's page says closed, with no reason.
  const DECLINE_REASON = "Needs more worship leading experience";
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  const moveDialog = hm.getByTestId("move-dialog");
  await moveDialog.getByLabel("Reason").fill(DECLINE_REASON);
  await moveDialog.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(moveDialog).toBeHidden();
  await expect(hm.getByTestId("profile-outcome")).toHaveText("Declined");
  await applicant.reload();
  await expect(applicant.getByTestId("applicant-closed")).toHaveText("This application is closed.");
  const closedText = await applicant.getByTestId("applicant-page").innerText();
  expect(closedText).not.toContain(DECLINE_REASON);
  expect(closedText).not.toContain("Declined");

  // A newer link opened elsewhere ends this one: /my clears the stale cookie through /my/forget.
  const other = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const otherPage = await other.newPage();
  const before = (await emailsTo(APPLICANT.email)).length;
  await otherPage.goto("/my");
  await otherPage.getByLabel("Email address").fill(APPLICANT.email);
  await otherPage.getByRole("button", { name: "Email me my link again" }).click();
  await expect(otherPage.getByTestId("link-again-done")).toBeVisible();
  await expect.poll(async () => (await emailsTo(APPLICANT.email)).length).toBeGreaterThan(before);
  const newer = (await emailsTo(APPLICANT.email)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]+/)![0];
  await otherPage.goto(newer);
  await expect(otherPage).toHaveURL(/\/my$/);
  await other.close();
  const visited: string[] = [];
  applicant.on("request", (r) => visited.push(new URL(r.url()).pathname));
  await applicant.goto("/my");
  await expect(applicant).toHaveURL(/\/my\/expired$/);
  expect(visited).toContain("/my/forget");
  await expect(applicant.getByTestId("link-expired")).toContainText("This link doesn't work any more.");
  expect((await phone.cookies()).find((c) => c.name === "hd_applicant")).toBeUndefined();

  // E04-REQ-40: the server logged nothing about the applicant.
  const log = await readFile(E2E_SERVER_LOG, "utf8").catch(() => "");
  for (const secret of [APPLICANT.email, "Quackenbush", token]) expect(log).not.toContain(secret);

  await phone.close();
  await hmContext.close();
  await pool.end();
});
