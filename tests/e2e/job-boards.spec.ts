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
  await expect(hm.getByTestId("saved-message").getByRole("link", { name: "Post it to job boards" })).toHaveAttribute("href", `/roles/${roleId}/boards`);
  // And the role's ⋯ menu has it for an open role, listed or not.
  await hm.getByRole("button", { name: "Role menu" }).click();
  await expect(hm.getByRole("menuitem", { name: "Post to job boards" })).toBeVisible();
  await hm.keyboard.press("Escape");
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

  // The posting kit: each field once, not hidden; what is missing links to where it is set.
  const kit = hm.getByTestId("posting-kit");
  await expect(kit.getByTestId("kit-title-value")).toHaveText(TITLE);
  await expect(kit.getByTestId("kit-pay")).toContainText("Not set.");
  await expect(kit.getByRole("link", { name: "Set pay" })).toHaveAttribute("href", `/roles/${roleId}/setup?step=2`);
  await expect(kit.getByTestId("kit-pay-copy")).toHaveCount(0);
  // The kit is written from the job page without being asked (the fake writer here), and swapped in.
  await expect(kit.getByTestId("kit-description-value")).toContainText("AI draft:");
  await expect(kit.getByTestId("kit-summary-value")).toContainText("AI draft:");
  // The job page's own text is one click away.
  await kit.getByTestId("kit-full-text").click();
  await kit.getByTestId("kit-description-copy").click();
  await expect(kit.getByTestId("kit-description-copy")).toContainText("Copied");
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

  // Short posts carry their own tagged link.
  await hm.getByTestId("short-bulletin-copy").click();
  await expect(hm.getByTestId("short-bulletin-copy")).toContainText("Copied");
  const bulletin = await hm.evaluate(() => navigator.clipboard.readText());
  expect(bulletin).toContain(`is hiring a ${TITLE}.`);
  expect(bulletin).toContain(`${origin}/jobs?source=bulletin`);
  await expect(hm.getByTestId("short-bulletin-value")).toBeHidden();
  await hm.getByTestId("short-bulletin-preview").click();
  await expect(hm.getByTestId("short-bulletin-value")).toHaveText(bulletin);

  // A person can change a text before copying it, and it stays changed.
  await hm.getByTestId("facebook-menu").click();
  await hm.getByTestId("facebook-edit").click();
  await hm.getByTestId("facebook-input").fill("Our own words about this job.");
  await hm.getByTestId("facebook-save").click();
  await expect(hm.getByTestId("facebook-input")).toHaveCount(0);
  await hm.reload();
  await expect(hm.getByTestId("short-facebook-value")).toHaveText("Our own words about this job.");
  // Writing it again asks first.
  await hm.getByTestId("facebook-menu").click();
  await hm.getByTestId("facebook-again").click();
  await hm.getByTestId("facebook-confirm-again").click();
  await hm.getByTestId("short-facebook-preview").click();
  await expect(hm.getByTestId("short-facebook-value")).toContainText("AI draft:");
  // One more post, asked for in a sentence.
  await hm.getByTestId("write-other-input").fill("A Sunday announcement");
  await hm.getByTestId("write-other-go").click();
  await expect(hm.getByTestId("short-extra")).toContainText("A Sunday announcement");

  // E13-REQ-33: Google and the church website are one line.
  await expect(hm.getByTestId("board-rich-results")).toHaveAttribute("href", `https://search.google.com/test/rich-results?url=${encodeURIComponent(`${origin}/jobs/${roleId}`)}`);

  // Paid boards are closed away until asked for.
  await expect(hm.getByTestId("board-row-churchstaffing")).toBeHidden();
  await hm.getByTestId("paid-boards").locator("summary").click();
  await expect(hm.getByTestId("board-row-churchstaffing")).toBeVisible();

  // The feed Indeed can pull: public, XML, this listed job with its tagged link.
  await hm.getByTestId("indeed-feed-copy").click();
  expect(await hm.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/jobs/feed.xml`);
  const anyone = await browser.newContext();
  const feed = await anyone.request.get(`${origin}/jobs/feed.xml`);
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toBe("application/xml; charset=utf-8");
  expect(feed.headers()["cache-control"]).toContain("max-age=600");
  expect(feed.headers()["x-robots-tag"]).toBeUndefined();
  expect(await feed.text()).toContain(`<url><![CDATA[${origin}/jobs/${roleId}?source=indeed]]></url>`);
  // The sign-in page points an applicant to the openings.
  const signInPage = await anyone.newPage();
  await signInPage.goto("/sign-in");
  await expect(signInPage.getByRole("link", { name: "See open positions" })).toHaveAttribute("href", "/jobs");
  await expectNoSeriousA11yIssues(signInPage);
  await anyone.close();

  // E13-REQ-32: one row a board: copy its link, open its post page, then mark it.
  const indeed = hm.getByTestId("board-row-indeed");
  await expect(indeed.getByTestId("board-status")).toHaveText("Not posted");
  await indeed.getByTestId("board-copy-indeed").click();
  await expect(indeed.getByTestId("board-copy-indeed")).toContainText("Copied");
  expect(await hm.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/jobs/${roleId}?source=indeed`);
  const open = indeed.getByTestId("board-open-indeed");
  await expect(open).toHaveAttribute("href", "https://indeed.com/hire/post-job");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await context.route("https://indeed.com/**", (route) => route.fulfill({ body: "stub" }));
  const popup = context.waitForEvent("page");
  await open.click();
  await (await popup).close();
  await expect(indeed.getByTestId("board-offer-indeed")).toBeVisible();
  await expectNoSeriousA11yIssues(hm);

  // E13-REQ-34: mark Indeed posted with the default dates; validation message.
  await indeed.getByTestId("board-offer-indeed").click();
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

  await hm.getByTestId("board-menu-linkedin").focus();
  await hm.keyboard.press("Enter");
  await expect(hm.getByTestId("board-mark-linkedin")).toBeFocused();
  await hm.keyboard.press("Escape");
  await expect(hm.getByTestId("board-menu-linkedin")).toBeFocused();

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

  // E13-REQ-35: close the role; Today shows a Take down item that links back.
  await pool.query(`UPDATE role SET status = 'filled', attachment_count = 0 WHERE id = $1`, [roleId]);
  await hm.goto("/");
  const card = hm.getByTestId("today-row").filter({ hasText: TITLE });
  await expect(card.first()).toContainText("Take down");
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 1280, height: 800 });
  await card.first().getByTestId("today-action").click();
  await expect(hm).toHaveURL(new RegExp(`/roles/${roleId}/boards$`));

  // E13-REQ-31 unlisted: the note shows; copy and Mark as posted are off; Mark taken down is on.
  await expect(hm.getByTestId("boards-unlisted-note")).toContainText("Open the role and take applications online to post it.");
  await expect(hm.getByTestId("board-copy-indeed")).toBeDisabled();
  await expect(hm.getByTestId("kit-description-copy")).toBeDisabled();
  await hm.getByTestId("board-menu-linkedin").click();
  await expect(hm.getByTestId("board-mark-linkedin")).toBeDisabled();
  await hm.keyboard.press("Escape");
  await hm.getByTestId("board-menu-indeed").click();
  await hm.getByTestId("board-takedown-indeed").click();
  await expect(hm.getByTestId("board-row-indeed").getByTestId("board-status")).toContainText("Taken down");
  // A taken-down board can be marked again (disabled here: the role is not listed).
  await hm.getByTestId("board-menu-indeed").click();
  await expect(hm.getByTestId("board-mark-indeed")).toBeDisabled();
  await hm.getByTestId("board-undo-indeed").click();
  await expect(hm.getByTestId("board-row-indeed").getByTestId("board-status")).toContainText("Posted");
  await expectNoSeriousA11yIssues(hm);
  await hm.setViewportSize({ width: 390, height: 844 });
  await expectNoSeriousA11yIssues(hm);
  expect(await hm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // 44px targets on a phone.
  for (const id of ["kit-title-copy", "board-copy-indeed", "board-menu-indeed", "short-facebook-preview", "short-facebook-copy", "facebook-menu", "kit-description-copy", "kit-menu"]) {
    expect((await hm.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(43.5);
  }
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
  await expect(ivy.getByTestId("today-row").filter({ hasText: "Take down" })).toHaveCount(0);
  await staff.close();
  await pool.end();
});
