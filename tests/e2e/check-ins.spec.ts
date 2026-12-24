import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { recordHireDialog, startDateIn } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";

/** Story 20.4: the new hire says how they feel; the manager is told on Home, reads it and marks it read. Made-up people. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "harper.checkins.hm@example.org";
const HIRE_EMAIL = "wren.checkins.e2e@example.org";

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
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
}

const SHOTS = "_bmad-output/initiative-hiring-dashboard/ux-portal-2026-12";

test("a new hire answers on their page and the manager reads it, on a computer and a phone", async ({ browser }) => {
  test.setTimeout(300_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const setup = await browser.newPage();
  await setup.goto("/sign-in");
  await setup.getByLabel("Church email address").fill(E2E_ADMIN_EMAIL);
  await setup.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(setup.getByRole("status")).toContainText(CONFIRMATION);
  await setup.close();
  await expect.poll(async () => (await pool.query(`SELECT 1 FROM "user" WHERE email = $1`, [E2E_ADMIN_EMAIL])).rowCount).toBe(1);
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Harper Quill', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`, [uuidv7(), HM_EMAIL]);
  await pool.end();

  const desktop = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 };
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const hm = await (await browser.newContext(desktop)).newPage();
  await signIn(hm, HM_EMAIL);
  await hm.goto("/roles");
  await hm.getByRole("button", { name: "+ New role" }).click();
  await hm.getByTestId("new-role-dialog").getByLabel("Title").fill("Welcome Coordinator");
  await hm.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(hm).toHaveURL(/\/setup$/);
  const roleUrl = hm.url().replace(/\/setup$/, "");
  await hm.getByRole("button", { name: "Role menu" }).click();
  await hm.getByRole("menuitem", { name: "Open role…" }).click();
  await hm.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(hm.getByTestId("role-status").first()).toHaveText("Open");
  await hm.goto(roleUrl);
  await hm.getByRole("button", { name: "+ Add candidate" }).click();
  const add = hm.getByTestId("add-candidate-dialog");
  await add.getByLabel("Name").fill("Wren Calloway");
  await add.getByLabel("Email address").fill(HIRE_EMAIL);
  await add.getByRole("button", { name: "Add candidate" }).click();
  await expect(hm.getByRole("heading", { name: "Wren Calloway", level: 1 })).toBeVisible();
  await recordHireDialog(hm, { closeRole: false, startDate: startDateIn(12) });
  await hm.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();
  const section = await openOnboarding(hm);
  const personUrl = hm.url();
  await section.getByRole("button", { name: "Start onboarding…" }).click();
  await hm.locator("[data-testid=onboarding-start-dialog][open]").getByRole("button", { name: "Start onboarding" }).click();
  await expect(section.getByTestId("onboarding-task").first()).toBeVisible();
  const card = section.getByTestId("new-hire-quick-word");
  await expect(card).toContainText("No answer yet.");

  const before = (await emailsTo(HIRE_EMAIL)).length;
  await section.getByRole("button", { name: "Send welcome", exact: true }).click();
  await hm.locator("[data-testid=welcome-send-dialog][open]").getByRole("button", { name: "Send welcome" }).click();
  await expect.poll(async () => (await emailsTo(HIRE_EMAIL)).length).toBeGreaterThan(before);
  const link = (await emailsTo(HIRE_EMAIL)).at(-1)!.text.match(/https?:\/\/\S+\/my\/open\/[A-Za-z0-9_-]{43}/)![0];

  const words = "Excited, and wondering where to park.";
  const hirePhone = await (await browser.newContext(phone)).newPage();
  await hirePhone.goto(link);
  const quick = hirePhone.getByTestId("quick-word");
  await expect(quick).toContainText("How do you feel about starting?");
  await expect(quick).toContainText("Goes to the staff who are helping you start.");
  await expect(quick.getByTestId("quick-word-send")).toBeDisabled();
  await quick.screenshot({ path: `${SHOTS}/built-check-ins-hire-card-phone.jpg`, type: "jpeg", quality: 85 });
  await quick.getByTestId("quick-word-box").fill("Excited.");
  await quick.getByTestId("quick-word-send").click();
  await expect(quick).toContainText("Thank you.");
  await quick.getByTestId("quick-word-change").click();
  await quick.getByTestId("quick-word-box").fill(words);
  await quick.getByTestId("quick-word-send").click();
  await expect(quick.getByTestId("quick-word-answer")).toHaveText(words);
  await hirePhone.reload();
  await expect(quick.getByTestId("quick-word-answer")).toHaveText(words);
  expect(await hirePhone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await quick.screenshot({ path: `${SHOTS}/built-check-ins-hire-thanks-phone.jpg`, type: "jpeg", quality: 85 });

  // The same link on a computer (opening it again on another browser keeps working).
  const hireDesktop = await (await browser.newContext(desktop)).newPage();
  await hireDesktop.goto(link);
  await hireDesktop.getByTestId("quick-word-change").click();
  await hireDesktop.getByTestId("quick-word").screenshot({ path: `${SHOTS}/built-check-ins-hire-card.jpg`, type: "jpeg", quality: 85 });

  const line = "Wren Calloway answered: How do you feel about starting?";
  const hmPhone = await (await browser.newContext(phone)).newPage();
  await signIn(hmPhone, HM_EMAIL);
  await hmPhone.goto("/");
  const phoneRow = hmPhone.getByTestId("today-row").filter({ hasText: "Wren Calloway" });
  await expect(phoneRow).toContainText(line);
  await expect(hmPhone.getByTestId("home")).not.toContainText("wondering where to park");
  await hmPhone.getByTestId("home-needs-you").screenshot({ path: `${SHOTS}/built-check-ins-needs-you-phone.jpg`, type: "jpeg", quality: 85 });

  await hm.goto("/");
  await expect(hm.getByTestId("today-row").filter({ hasText: "Wren Calloway" })).toContainText(line);
  await hm.getByTestId("home-needs-you").screenshot({ path: `${SHOTS}/built-check-ins-needs-you.jpg`, type: "jpeg", quality: 85 });
  await hm.getByTestId("today-line").filter({ hasText: line }).getByRole("link", { name: "Read it" }).click();
  await expect(hm).toHaveURL(personUrl);
  await expect(card).toContainText(`Wren answered: ${words}`);
  await card.screenshot({ path: `${SHOTS}/built-check-ins-staff-card.jpg`, type: "jpeg", quality: 85 });

  await hmPhone.goto(personUrl);
  const phoneCard = hmPhone.getByTestId("new-hire-quick-word");
  await phoneCard.screenshot({ path: `${SHOTS}/built-check-ins-staff-card-phone.jpg`, type: "jpeg", quality: 85 });
  await phoneCard.getByTestId("quick-word-read").click();
  await expect(phoneCard.getByTestId("quick-word-read")).toHaveCount(0);
  await hmPhone.goto("/");
  await expect(hmPhone.getByTestId("home")).not.toContainText(line);
});
