import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "boards.manager@example.org";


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
  await page.goto("/roles");
}

async function createOpenRole(hm: Page, title: string): Promise<string> {
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).first().click();
  const dialog = hm.getByTestId("new-role-dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = hm.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1]!;
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  return roleId;
}



const TITLE = "Boards Youth Pastor";
const INT_EMAIL = "boards.interviewer@example.org";

test("post to job boards: kit, copy, marks, take-down reminder, access", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  for (const [email, name, role] of [[HM_EMAIL, "Bo Boards", "hiring_manager"], [INT_EMAIL, "Ivy Interviewer", "interviewer"]]) {
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, $2, $3, true, $4, true) ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), name, email, role],
    );
  }
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const hm = await context.newPage();
  await signIn(hm, HM_EMAIL);
  const roleId = await createOpenRole(hm, TITLE);
  await pool.query(`UPDATE role SET takes_applications = true, public_description = 'Lead **youth** ministry.\n\n- Mentor\n- Teach', location = 'Lemont, IL', employment_type = 'full_time' WHERE id = $1`, [roleId]);
  const origin = new URL(hm.url()).origin;

  // E13-REQ-31: the entry point, after Share.
  await hm.goto(`/roles/${roleId}/setup`);
  await hm.getByTestId("post-to-boards").click();
  await expect(hm).toHaveURL(new RegExp(`/roles/${roleId}/boards$`));
  await expect(hm.getByRole("heading", { name: "Post to job boards" })).toBeVisible();

  // E13-REQ-33: automatic boards have no copy fields; Rich Results link is encoded.
  const google = hm.getByTestId("board-row-google");
  await expect(google).toContainText("Shows in Google's job search while the role is listed.");
  await expect(google.getByRole("button")).toHaveCount(0);
  await expect(google.getByTestId("board-rich-results")).toHaveAttribute("href", `https://search.google.com/test/rich-results?url=${encodeURIComponent(`${origin}/jobs/${roleId}`)}`);
  await expect(hm.getByTestId("board-row-website")).toContainText("Shows on the church website through the Website kit.");

  // E13-REQ-32: expand Indeed and copy the apply link and the formatted description.
  const indeed = hm.getByTestId("board-row-indeed");
  await expect(indeed.getByTestId("board-status")).toHaveText("Not posted");
  const toggle = hm.getByTestId("board-toggle-indeed");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const open = indeed.getByRole("link", { name: /Open Indeed's post page/ });
  await expect(open).toHaveAttribute("href", "https://indeed.com/hire/post-job");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await expect(indeed.getByText("Choose 'Apply on company site' and paste the apply link.")).toBeVisible();
  await expect(indeed.getByTestId("indeed-pay")).toContainText("Not set");
  await expect(indeed.getByTestId("indeed-pay-copy")).toHaveCount(0);
  await indeed.getByTestId("indeed-apply-link-copy").click();
  await expect(hm.getByRole("status").filter({ hasText: "Copied" })).toBeVisible();
  expect(await hm.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/jobs/${roleId}?source=indeed`);
  await indeed.getByTestId("indeed-description-html-copy").click();
  await expect(hm.getByTestId("indeed-description-html-copy")).toContainText("Copied");
  const readClip = () =>
    hm.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return { types: item.types, html: item.types.includes("text/html") ? await (await item.getType("text/html")).text() : "", text: await (await item.getType("text/plain")).text() };
    });
  await expect.poll(async () => (await readClip()).html).not.toBe("");
  const clip = await readClip();
  expect(clip.types).toEqual(expect.arrayContaining(["text/html", "text/plain"]));
  expect(clip.html).toContain("<strong>youth</strong>");
  expect(clip.html).toContain("<li>Mentor</li>");
  expect(clip.text).toContain("Lead youth ministry.");
  await expectNoSeriousA11yIssues(hm);

  // E13-REQ-34: mark Indeed posted with the default dates; validation message.
  await indeed.getByTestId("board-mark-indeed").click();
  const dialog = hm.getByTestId("board-dialog-indeed");
  await dialog.getByTestId("post-ends-on").fill("2000-01-01");
  await dialog.getByTestId("post-save").click();
  await expect(dialog.getByText("End date can't be before the posted date.")).toBeVisible();
  const today = await dialog.getByTestId("post-posted-on").inputValue();
  const plus30 = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  await dialog.getByTestId("post-ends-on").fill(plus30);
  await dialog.getByTestId("post-save").click();
  await expect(indeed.getByTestId("board-status")).toContainText("Posted");
  await expect(indeed.getByTestId("board-status")).toContainText("ends");
  await expect.poll(async () => (await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'board_post.marked' AND outcome = 'allowed'`)).rows[0].n).toBe(1);

  // E13-REQ-32: applications whose source is the board's label are counted.
  await pool.query(`UPDATE application SET source = 'Indeed' WHERE role_id = $1`, [roleId]);
  // Other board: a bad address is refused on the field.
  await hm.getByTestId("other-add").click();
  const other = hm.getByTestId("other-dialog");
  await other.getByTestId("other-name").fill("Diocese list");
  await other.getByTestId("other-url").fill("javascript:alert(1)");
  await other.getByTestId("post-save").click();
  await expect(other.getByText("Enter a web address starting with https://.")).toBeVisible();
  await other.getByTestId("other-url").fill("https://example.org/jobs");
  await other.getByTestId("post-save").click();
  await expect(hm.getByTestId("other-post")).toContainText("Diocese list");

  // E13-REQ-35: close the role; Needs you shows a Take down item that links back.
  await pool.query(`UPDATE role SET status = 'filled', attachment_count = 0 WHERE id = $1`, [roleId]);
  await hm.goto("/");
  const card = hm.getByTestId("needs-you-job-posts");
  await expect(card).toContainText(TITLE);
  await expect(card.getByTestId("needs-you-job-post").first()).toContainText("Take down");
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 1280, height: 800 });
  await card.getByTestId("needs-you-job-post-action").first().click();
  await expect(hm).toHaveURL(new RegExp(`/roles/${roleId}/boards$`));

  // E13-REQ-31 unlisted: the note shows; copy and Mark as posted are off; Mark taken down is on.
  await expect(hm.getByTestId("boards-unlisted-note")).toHaveText("Open the role and take applications online to post it.");
  await expect(hm.getByTestId("board-mark-linkedin")).toBeDisabled();
  await hm.getByTestId("board-toggle-indeed").click();
  await expect(hm.getByTestId("indeed-apply-link-copy")).toBeDisabled();
  await hm.getByTestId("board-takedown-indeed").click();
  await expect(hm.getByTestId("board-row-indeed").getByTestId("board-status")).toContainText("Taken down");
  // A taken-down board can be marked again (disabled here: the role is not listed).
  await expect(hm.getByTestId("board-mark-indeed")).toBeDisabled();
  await hm.getByTestId("board-undo-indeed").click();
  await expect(hm.getByTestId("board-row-indeed").getByTestId("board-status")).toContainText("Posted");
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();

  // E13-REQ-31 / 36: an interviewer has no link, is refused on the page, and it is recorded.
  const staff = await browser.newContext();
  const ivy = await staff.newPage();
  await signIn(ivy, INT_EMAIL);
  await ivy.goto(`/roles/${roleId}`);
  await expect(ivy.getByTestId("post-to-boards")).toHaveCount(0);
  await ivy.goto(`/roles/${roleId}/boards`);
  await expect(ivy.getByRole("heading", { name: "Post to job boards" })).toHaveCount(0);
  await expect.poll(async () => (await pool.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = 'job_boards.viewed' AND outcome = 'refused'`)).rows[0].n).toBe(1);
  await ivy.goto("/");
  await expect(ivy.getByTestId("needs-you-job-posts")).toHaveCount(0);
  await staff.close();
  await pool.end();
});
