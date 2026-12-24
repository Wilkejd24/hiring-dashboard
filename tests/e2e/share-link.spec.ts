import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { showAllSections } from "./profile-tabs";

/**
 * Story 3.3 (E03-REQ-15..31): the hiring manager shares two of three
 * candidates; a committee member opens the link in a fresh browser at phone
 * width (375 px), gives a name, reads the two writeups and documents and
 * nothing else; the hiring manager sees the viewer and revokes; the link,
 * its pages and a new open show "This link no longer works".
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "shari.sharer@example.org";
const ROLE = "Share Worship Director";
const DEAD = "This link no longer works. Ask the hiring manager for a new one.";
const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`);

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

async function addCandidate(hm: Page, roleUrl: string, name: string, email: string, resume?: string) {
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Email address").fill(email);
  if (resume) await add.getByLabel("Resume").setInputFiles({ name: resume, mimeType: "application/pdf", buffer: pdf(name) });
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name, level: 1 })).toBeVisible();
  return hm.url();
}

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
}

test("hiring manager shares two candidates; a committee member reads them on a phone; revoke kills the link", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  try {
    const setup = await browser.newPage();
    await setup.goto("/sign-in");
    await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
    await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
    await setup.close();
    await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
    await pool.query(
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Shari Sharer', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );

    // The hiring manager opens a role with three candidates; Sam has a writeup and a resume.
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

    const samUrl = await addCandidate(hm, roleUrl, "Sam Rivera", "sam.share@example.org", "Sam resume.pdf");
    await addCandidate(hm, roleUrl, "Kim Lee", "kim.share@example.org");
    await addCandidate(hm, roleUrl, "Lou Park", "lou.share@example.org");
    await hm.goto(samUrl);
    await showAllSections(hm);
    const writeup = hm.getByTestId("writeup-card");
    await writeup.getByRole("button", { name: "Write" }).click();
    await writeup.getByLabel("Summary of the candidate").fill("Leads worship with warmth.");
    await writeup.getByLabel("Concerns we still have").fill("New to choir directing.");
    await writeup.getByRole("button", { name: "Save", exact: true }).click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Writeup saved");

    // E03-REQ-15, 16, 18: create "Personnel committee" with Sam and Kim; the address is shown once.
    // Story 7.7 (E07-REQ-83..85): Share with committee in the ⋯ menu opens the Committee link tab with the create dialog.
    await hm.goto(roleUrl);
    await hm.getByRole("button", { name: "Role menu" }).click();
    await hm.getByRole("menuitem", { name: "Share with committee" }).click();
    await expect(hm).toHaveURL(/\/committee\?new=1$/);
    await expect(hm.getByTestId("share-link-dialog")).toBeVisible();
    await expect(hm.getByTestId("share-links-card")).toHaveCount(1);
    await hm.goto(`${roleUrl}/committee`);
    const card = hm.getByTestId("share-links-card");
    await expect(card.getByTestId("link-opened-count")).toHaveText("Opened through a link: 0");
    // OKR-3 (hiring manager, 2026-12-15): the emailed-attachment count sits beside it while the role is open.
    await expect(card.getByTestId("emailed-attachment-count")).toHaveText("Emailed attachments: entered when the role is Filled or Closed");
    await card.getByRole("button", { name: "New committee link" }).click();
    const dialog = hm.getByTestId("share-link-dialog");
    await dialog.getByLabel("Label").fill("Personnel committee");
    await dialog.getByLabel("Sam Rivera").check();
    await dialog.getByLabel("Kim Lee").check();
    await dialog.getByRole("button", { name: "Create link" }).click();
    const addressBox = dialog.getByTestId("share-address");
    await expect(addressBox).toHaveValue(/\/r#[A-Za-z0-9_-]{43}$/);
    const address = await addressBox.inputValue();
    await expect(dialog.getByRole("button", { name: "Copy" })).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    const row = card.getByTestId("share-link-row");
    await expect(row.getByTestId("share-link-label")).toHaveText("Personnel committee");
    await expect(row.getByTestId("share-link-status")).toHaveText("Active");
    await expect(row.getByTestId("share-link-count")).toHaveText("2 candidates");
    await expect(hm.getByText(address.split("#")[1])).toHaveCount(0);
    await hm.goto(samUrl);
    await hm.getByRole("button", { name: "More", exact: true }).click();
    await hm.getByRole("menuitem", { name: "Committee links" }).click();
    await expect(hm.getByTestId("profile-share-link")).toHaveText("Personnel committee");
    await hm.getByTestId("links-dialog").getByRole("button", { name: "Close" }).click();

    // E03-REQ-26: a fresh phone-sized browser opens the link: name first, no candidate yet.
    const phoneContext = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
    const phone = await phoneContext.newPage();
    const reviewPage = phone.waitForResponse((r) => /\/review\/[0-9a-f-]{36}$/.test(r.url()) && r.request().resourceType() === "document");
    await phone.goto(address);
    await expect(phone.getByTestId("name-step")).toBeVisible();
    // Epic 3 retro A6: review pages are never indexed and never cached.
    const headers = (await reviewPage).headers();
    expect(headers["x-robots-tag"]).toContain("noindex");
    expect(headers["cache-control"]).toContain("no-store");
    expect(phone.url()).toMatch(/\/review\/[0-9a-f-]{36}$/);
    expect(phone.url()).not.toContain("#");
    await expect(phone.getByText("Sam Rivera")).toHaveCount(0);
    await noSideScroll(phone);
    await phone.getByLabel("Your name").fill("Ruth Elder");
    await phone.getByRole("button", { name: "Continue" }).click();

    // E03-REQ-27: the role and the two picked candidates, nothing else.
    await expect(phone.getByTestId("review-role")).toHaveText(ROLE);
    await expect(phone.getByTestId("review-candidate")).toHaveCount(2);
    await expect(phone.getByText("Lou Park")).toHaveCount(0);
    await noSideScroll(phone);
    await phone.getByTestId("review-candidate").filter({ hasText: "Sam Rivera" }).click();
    await expect(phone.getByTestId("review-name")).toHaveText("Sam Rivera");
    await expect(phone.getByTestId("review-writeup-summary")).toHaveText("Leads worship with warmth.");
    await expect(phone.getByTestId("review-writeup-concerns")).toHaveText("New to choir directing.");
    await expect(phone.getByTestId("review-document")).toContainText("Sam resume.pdf");
    await expect(phone.getByText("sam.share@example.org")).toHaveCount(0);
    await noSideScroll(phone);
    const candidateUrl = phone.url();

    // E03-REQ-29: the document downloads through a 5-minute file link.
    const download = phone.waitForEvent("download");
    await phone.getByTestId("review-document").getByRole("button", { name: "Download" }).click();
    expect((await download).suggestedFilename()).toBe("Sam resume.pdf");

    // E03-REQ-24, 35: the hiring manager sees the viewer and the opened count.
    await hm.goto(`${roleUrl}/committee`);
    await expect(card.getByTestId("share-link-viewer")).toHaveCount(1);
    await expect(card.getByTestId("share-link-viewer")).toContainText("Ruth Elder");
    await expect(card.getByTestId("share-link-viewer")).toContainText("1 open");
    await expect(card.getByTestId("link-opened-count")).toHaveText("Opened through a link: 1");

    // E03-REQ-21, 22: revoke; the open page, a reload and a new open all show the dead page.
    await card.getByRole("button", { name: "Revoke" }).click();
    await hm.getByTestId("share-link-revoke-dialog").getByRole("button", { name: "Revoke link" }).click();
    await expect(row.getByTestId("share-link-status")).toHaveText("Revoked");
    await phone.goto(candidateUrl);
    await expect(phone.getByTestId("dead-link")).toContainText(DEAD);
    await expect(phone.getByText("Sam Rivera")).toHaveCount(0);
    const stranger = await browser.newContext({ viewport: { width: 375, height: 740 } });
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(address);
    await expect(strangerPage.getByTestId("dead-link")).toContainText(DEAD);

    // Story 7.15 (E07-REQ-88..91): tick two candidates in the list and share them; the address is copied; then add a third to that link.
    await hm.goto(roleUrl);
    await expect(hm.getByTestId("selection-bar")).toHaveCount(0);
    for (const name of ["Kim Lee", "Lou Park"]) await hm.getByLabel(`Select ${name}`).check();
    await expect(hm.getByTestId("selection-count")).toHaveText("2 selected");
    await hm.getByTestId("selection-share").click();
    const picked = hm.getByTestId("share-link-dialog");
    await expect(picked.getByLabel("Kim Lee")).toBeChecked();
    await expect(picked.getByLabel("Lou Park")).toBeChecked();
    await expect(picked.getByLabel("Sam Rivera")).not.toBeChecked();
    await picked.getByLabel("Label").fill("Elders");
    await picked.getByRole("button", { name: "Create link" }).click();
    await expect(picked.getByTestId("share-address")).toHaveValue(/\/r#/);
    await picked.getByRole("button", { name: "Done" }).click();
    await hm.getByLabel("Select Sam Rivera").check();
    await hm.getByLabel("Add to an existing link").selectOption({ label: "Elders" });
    await hm.getByTestId("selection-add").click();
    await expect(hm.getByTestId("saved-message")).toHaveText("Link updated");
    await hm.goto(`${roleUrl}/committee`);
    await expect(hm.getByTestId("share-link-row").filter({ hasText: "Elders" }).getByTestId("share-link-count")).toHaveText("3 candidates");

    await stranger.close();
    await phoneContext.close();
    await hmContext.close();
  } finally {
    await pool.end();
  }
});
