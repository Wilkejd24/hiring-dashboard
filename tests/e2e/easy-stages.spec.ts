import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 17.4: stages change where the work is, and a new one works for people already in the role. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "sol.stages@example.org";
const ROLE = "Stages Kitchen Lead";
/** Set to a folder to also write the screenshots for the hiring manager. */
const SHOTS = process.env.STAGE_SHOTS;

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
  await page.goto("/roles");
}

async function atLeast44(control: Locator) {
  const box = (await control.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(43.5);
  expect(box.width).toBeGreaterThanOrEqual(43.5);
}

test("stages are added, renamed, moved and removed from the board, the role menu and Setup", async ({ browser }) => {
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
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Sol Stages', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
      [uuidv7(), HM_EMAIL],
    );

    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await signIn(page, HM_EMAIL);
    await page.getByRole("button", { name: "+ New role" }).click();
    await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
    await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
    await expect(page).toHaveURL(/\/setup$/);
    const roleUrl = page.url().replace(/\/setup$/, "");
    const roleId = roleUrl.split("/").pop()!;
    await page.getByRole("button", { name: "Role menu" }).click();
    await page.getByRole("menuitem", { name: "Open role…" }).click();
    await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(page.getByTestId("role-status").first()).toHaveText("Open");
    for (const name of ["Ivo Larch", "June Pell", "Kit Orrin", "Lena Vasquer"]) {
      await page.goto(roleUrl);
      await page.getByRole("button", { name: "+ Add candidate" }).click();
      const dialog = page.getByTestId("add-candidate-dialog");
      await dialog.getByLabel("Name").fill(name);
      await dialog.getByLabel("Email address").fill(`${name.toLowerCase().replace(" ", ".")}.stages@example.org`);
      await dialog.getByRole("button", { name: "Add candidate" }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    }
    const stages = async () =>
      (await pool.query(`SELECT definition FROM role_setup_version WHERE role_id = $1 ORDER BY version DESC LIMIT 1`, [roleId])).rows[0].definition
        .stages as { id: string; name: string }[];
    const names = async () => (await stages()).map((s) => s.name);
    const original = await stages();
    const second = original[1];
    const stageOf = async (name: string) =>
      (await pool.query(`SELECT a.stage_id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = $1 AND a.role_id = $2`, [name, roleId])).rows[0].stage_id as string;
    // Two people in the second stage, one of them archived.
    await pool.query(`UPDATE application SET stage_id = $2 WHERE role_id = $1 AND person_id IN (SELECT id FROM person WHERE name IN ('June Pell', 'Kit Orrin'))`, [roleId, second.id]);
    await pool.query(`UPDATE person SET archived_at = now(), archived_by = (SELECT id FROM "user" WHERE email = $1) WHERE name = 'Kit Orrin'`, [HM_EMAIL]);

    await page.goto(roleUrl);
    await page.getByTestId("view-board").click();
    const columns = page.getByTestId("board-column");
    const notice = page.getByTestId("stage-notice");
    await expect(columns).toHaveCount(original.length);

    // + Add stage at the end: a name, saved at once, with Undo.
    await page.getByTestId("add-stage").click();
    const dialog = page.getByTestId("stage-dialog");
    await dialog.getByLabel("Name").fill("Reference check");
    await dialog.getByRole("button", { name: "Add stage" }).click();
    await expect(columns).toHaveCount(original.length + 1);
    await expect(notice).toContainText("Added “Reference check”.");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(columns).toHaveCount(original.length);

    // A column's menu, by keyboard: Escape returns to its button.
    const menuButton = page.getByRole("button", { name: `${second.name} stage`, exact: true });
    await menuButton.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/column-menu-1280.png`, animations: "disabled" });
    await expect(page.getByTestId("column-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menuButton).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("column-menu")).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await page.keyboard.press("Escape");

    // Add after this stage.
    await menuButton.click();
    await page.getByRole("menuitem", { name: "Add stage after this" }).click();
    await dialog.getByLabel("Name").fill("Phone screen");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/add-stage-1280.png`, animations: "disabled" });
    await dialog.getByRole("button", { name: "Add stage" }).click();
    await expect(columns.nth(2)).toHaveAttribute("aria-label", "Phone screen, 0");

    // Move left keeps the focus on the column that moved.
    const added = page.getByRole("button", { name: "Phone screen stage", exact: true });
    await added.click();
    await page.getByRole("menuitem", { name: "Move left" }).click();
    await expect(columns.nth(1)).toHaveAttribute("aria-label", "Phone screen, 0");
    await expect(added).toBeFocused();

    // A name already used is refused in plain words.
    await added.click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await dialog.getByLabel("Name").fill(second.name);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toContainText(/different name|already|unique/i);
    await dialog.getByLabel("Name").fill("Phone call");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(columns.nth(1)).toHaveAttribute("aria-label", "Phone call, 0");

    // Removing a stage with people asks where they go, archived ones counted.
    await page.getByRole("button", { name: `${second.name} stage`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Remove…" }).click();
    await expect(dialog).toContainText("2 people are in");
    await expect(dialog).toContainText("1 of them archived");
    await dialog.getByLabel("Move all of them to").selectOption({ label: "Phone call" });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/remove-with-people-1280.png`, animations: "disabled" });
    await dialog.getByRole("button", { name: "Move 2 people and remove" }).click();
    await expect(notice).toContainText("Moved 2 people to Phone call");
    await expect(columns).toHaveCount(original.length);
    const phoneCall = (await stages()).find((s) => s.name === "Phone call")!;
    expect(await stageOf("June Pell")).toBe(phoneCall.id);
    expect(await stageOf("Kit Orrin")).toBe(phoneCall.id);
    expect(
      (await pool.query(`SELECT count(*)::int AS n FROM application_history h JOIN application a ON a.id = h.application_id WHERE a.role_id = $1 AND h.reason = $2`, [roleId, `Stage removed: ${second.name}`])).rows[0].n,
    ).toBe(2);
    await expect(page.locator("body")).not.toContainText(/setup version/i);

    // Phone: "Edit stages" in the role's ⋯ menu.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await context.storageState() });
    const small = await phone.newPage();
    await small.goto(roleUrl);
    await small.getByTestId("view-list").tap();
    await small.getByRole("button", { name: "Role menu" }).tap();
    await small.getByRole("menuitem", { name: "Edit stages" }).tap();
    const edit = small.getByTestId("edit-stages");
    await expect(edit.getByTestId("edit-stage-row")).toHaveCount(original.length);
    for (const control of ["Move Phone call up", "Move Phone call down", "Remove Phone call"]) await atLeast44(edit.getByRole("button", { name: control }));
    await edit.getByLabel("Add a stage").fill("Trial shift");
    await edit.getByRole("button", { name: "Add stage" }).tap();
    await expect(edit.getByTestId("edit-stage-row")).toHaveCount(original.length + 1);
    await edit.getByRole("button", { name: "Move Trial shift up" }).tap();
    await expect.poll(async () => (await names()).at(-2)).toBe("Trial shift");
    await edit.getByLabel("Stage 1 name").fill("New in");
    await edit.getByLabel("Stage 1 name").press("Enter");
    await expect.poll(async () => (await names())[0]).toBe("New in");
    await expectNoSeriousA11yIssues(small);
    expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/edit-stages-390.png`, animations: "disabled" });
    await edit.getByRole("button", { name: "Remove Phone call" }).tap();
    await expect(edit).toContainText("2 people are in");
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/remove-with-people-390.png`, animations: "disabled" });
    await edit.getByRole("button", { name: "Cancel" }).tap();
    // An empty stage goes after one confirmation, and can be undone.
    await edit.getByRole("button", { name: "Remove Trial shift" }).tap();
    await edit.getByRole("button", { name: "Remove stage" }).tap();
    await expect(edit.getByTestId("edit-stage-row")).toHaveCount(original.length);
    await edit.getByRole("button", { name: "Undo" }).tap();
    await expect(edit.getByTestId("edit-stage-row")).toHaveCount(original.length + 1);
    await edit.getByRole("button", { name: "Done" }).tap();
    await expect(edit).toBeHidden();

    // The Setup tab follows the same rule: the move happens when the change is saved.
    await page.goto(`${roleUrl}/setup?step=3`);
    await page.getByRole("button", { name: "Remove Phone call" }).click();
    await expect(dialog).toContainText("2 people are in");
    await dialog.getByLabel("Move all of them to").selectOption({ label: "New in" });
    await dialog.getByRole("button", { name: "Move 2 people and remove" }).click();
    expect(await stageOf("June Pell")).toBe(phoneCall.id);
    await page.getByRole("button", { name: "Save stages" }).click();
    await expect(page.getByText("Stages saved.")).toBeVisible();
    expect(await stageOf("June Pell")).toBe(original[0].id);
    expect((await pool.query(`SELECT count(*)::int AS n FROM message WHERE to_email LIKE '%.stages@example.org'`)).rows[0].n).toBe(0);
    await phone.close();
    await context.close();
  } finally {
    await pool.end();
  }
});
