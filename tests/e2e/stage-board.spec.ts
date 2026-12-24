import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 17.1: the stage board. Dragging and "Move to stage" move a candidate under the profile's own rules. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "bea.board@example.org";
const ROLE = "Board Facilities Lead";
/** Set to a folder to also write the screenshots for the hiring manager. */
const SHOTS = process.env.BOARD_SHOTS;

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

async function drag(page: Page, card: Locator, to: () => Locator) {
  // The page streams in: wait until the card is on screen, not just in the document.
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const from = (await card.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 3 });
  const box = (await to().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 60), { steps: 8 });
  await page.mouse.up();
}

test("candidates move by dragging and from the card's menu, with the profile's own rules", async ({ browser }) => {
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
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Bea Board', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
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
    await page.getByRole("button", { name: "Role menu" }).click();
    await page.getByRole("menuitem", { name: "Open role…" }).click();
    await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
    await expect(page.getByTestId("role-status").first()).toHaveText("Open");
    for (const name of ["Ada Fernsby", "Boaz Quill", "Cleo Marrow", "Dov Larkin", "Esme Holloway"]) {
      await page.goto(roleUrl);
      await page.getByRole("button", { name: "+ Add candidate" }).click();
      const dialog = page.getByTestId("add-candidate-dialog");
      await dialog.getByLabel("Name").fill(name);
      await dialog.getByLabel("Email address").fill(`${name.toLowerCase().replace(" ", ".")}@example.org`);
      await dialog.getByRole("button", { name: "Add candidate" }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    }
    for (const [name, rating] of [["Ada Fernsby", "top_candidate"], ["Boaz Quill", "strong"], ["Cleo Marrow", "maybe"]]) {
      await pool.query(`UPDATE application SET rating = $2 WHERE person_id IN (SELECT id FROM person WHERE name = $1)`, [name, rating]);
    }
    const stageOf = async (name: string) =>
      (await pool.query(`SELECT a.stage_id, a.outcome FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = $1`, [name])).rows[0] as {
        stage_id: string;
        outcome: string | null;
      };

    // List is the default; the choice is remembered on this device.
    await page.goto(roleUrl);
    await expect(page.getByTestId("candidate-row")).toHaveCount(5);
    await page.getByTestId("view-board").click();
    await expect(page.getByTestId("board-card")).toHaveCount(5);
    await page.reload();
    await expect(page.getByTestId("board-card")).toHaveCount(5);
    const column = (n: number) => page.getByTestId("board-column").nth(n);
    const card = (name: string) => page.getByTestId("board-card").filter({ hasText: name });
    const count = (n: number) => column(n).getByTestId("board-count");
    await expect(count(0)).toHaveText("5");

    // Forward: moves at once, saved by the server, nothing emailed.
    const first = (await stageOf("Ada Fernsby")).stage_id;
    await drag(page, card("Ada Fernsby"), () => column(1));
    await expect(count(1)).toHaveText("1");
    await expect(page.getByTestId("saved-message")).toContainText("Moved Ada Fernsby to");
    await expect.poll(async () => (await stageOf("Ada Fernsby")).stage_id).not.toBe(first);
    await expect(count(0)).toHaveText("4");
    await expect(page).toHaveURL(new RegExp(`${roleUrl.split("/").pop()}$`));
    await drag(page, card("Boaz Quill"), () => column(2));
    await expect(count(2)).toHaveText("1");
    await expect(page.getByTestId("saved-message")).toContainText("Moved Boaz Quill to");
    await drag(page, card("Cleo Marrow"), () => column(1));
    await expect(count(1)).toHaveText("2");
    await expect(page.getByTestId("saved-message")).toContainText("Moved Cleo Marrow to");
    if (SHOTS) {
      await expect(page.getByTestId("saved-message")).toHaveCount(0);
      await page.mouse.move(0, 0);
      await page.screenshot({ path: `${SHOTS}/board-1280.png`, animations: "disabled" });
      const from = (await card("Dov Larkin").boundingBox())!;
      await page.mouse.move(from.x + 40, from.y + 20);
      await page.mouse.down();
      const to = (await column(1).boundingBox())!;
      await page.mouse.move(to.x + 100, to.y + 140, { steps: 8 });
      await page.screenshot({ path: `${SHOTS}/board-1280-dragging.png`, animations: "disabled" });
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect(count(0)).toHaveText("2");
    }

    // Back: the reason dialog opens; Cancel puts the card back, a reason moves it.
    await drag(page, card("Boaz Quill"), () => column(0));
    const dialog = page.getByTestId("move-dialog");
    await expect(dialog).toBeVisible();
    await expect(count(2)).toHaveText("0");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(count(2)).toHaveText("1");
    await drag(page, card("Boaz Quill"), () => column(0));
    await dialog.getByLabel("Reason").fill("Moved on too soon.");
    await dialog.getByRole("button", { name: "Move", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(count(0)).toHaveText("3");
    await expect.poll(async () => (await stageOf("Boaz Quill")).stage_id).toBe(first);

    // The end targets show only while dragging and open the existing dialogs.
    await expect(page.getByTestId("board-end-targets")).toHaveCount(0);
    await drag(page, card("Dov Larkin"), () => page.getByTestId("board-end-targets").getByText("Record hire…"));
    await page.getByTestId("hired-dialog").getByRole("button", { name: "Cancel" }).click();
    await drag(page, card("Dov Larkin"), () => page.getByTestId("board-end-targets").getByText("Decline…"));
    // The same offer as the profile's Decline, off unless chosen.
    await expect(dialog.getByLabel("Add to the decision batch")).toBeChecked();
    await expect(dialog.getByLabel("Send the decision message now")).not.toBeChecked();
    await dialog.getByLabel("Reason").fill("Not the right fit.");
    await dialog.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(dialog).toBeHidden();
    // Active hides the ended.
    await expect(page.getByTestId("board-card")).toHaveCount(4);
    await expect.poll(async () => (await stageOf("Dov Larkin")).outcome).toBe("declined");

    // Without dragging: the keyboard opens the card's ⋯ menu, and focus comes back to it.
    await page.getByRole("button", { name: "Actions for Esme Holloway" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Move to stage" }).focus();
    await page.keyboard.press("Enter");
    const menu = page.getByTestId("move-to-dialog");
    await expect(menu.getByRole("button", { name: /· current$/ })).toBeDisabled();
    const second = (await column(1).locator("h2 span").first().textContent())!;
    await menu.getByRole("button", { name: second, exact: true }).focus();
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Move", exact: true }).click();
    await expect(count(1)).toHaveText("3");
    await expect(page.getByRole("button", { name: "Actions for Esme Holloway" })).toBeFocused();

    // Someone else moved them first: refused in plain words, and the card shows where they are.
    const stale = (await stageOf("Esme Holloway")).stage_id;
    await pool.query(`UPDATE application SET stage_id = $2 WHERE person_id IN (SELECT id FROM person WHERE name = $1)`, ["Esme Holloway", first]);
    await drag(page, card("Esme Holloway"), () => column(3));
    await expect(page.getByTestId("board-problem")).toContainText("Someone else moved this candidate");
    await expect(column(0).getByText("Esme Holloway")).toBeVisible();
    expect((await stageOf("Esme Holloway")).stage_id).not.toBe(stale);

    // The filters apply to both.
    await page.getByTestId("showing-summary").click();
    await page.getByTestId("stage-chip").filter({ hasText: /^All/ }).click();
    await expect(page.getByTestId("board-card")).toHaveCount(5);
    // An ended card keeps its menu, without the moves.
    await card("Dov Larkin").getByRole("button", { name: "Actions for Dov Larkin" }).click();
    await expect(page.getByRole("menuitem", { name: "Add note" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Move to stage" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expectNoSeriousA11yIssues(page);
    expect((await pool.query(`SELECT count(*)::int AS n FROM message WHERE to_email LIKE 'dov.%'`)).rows[0].n).toBe(0);

    // Phone: swipe between columns; the ⋯ menu is the way to move.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await context.storageState() });
    const small = await phone.newPage();
    await small.goto(roleUrl);
    await expect(small.getByTestId("board-card")).toHaveCount(4);
    await expect(small.getByTestId("stage-board")).toBeVisible();
    expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const board = small.getByTestId("stage-board");
    expect(await board.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // The toolbar is two tidy lines: + Add sits beside the view switch.
    const add = small.getByRole("button", { name: /Add/ }).first();
    const besideSwitch = async () => {
      const a = (await add.boundingBox())!;
      const v = (await small.getByTestId("view-list").boundingBox())!;
      return Math.abs(a.y + a.height / 2 - (v.y + v.height / 2));
    };
    await expect.poll(besideSwitch).toBeLessThan(8);
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/board-390.png`, animations: "disabled" });
    await small.getByRole("button", { name: "Actions for Ada Fernsby" }).tap();
    await small.getByRole("menuitem", { name: "Move to stage" }).tap();
    await expect(small.getByTestId("move-to-dialog")).toBeVisible();
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/board-390-move.png`, animations: "disabled" });
    await small.getByTestId("move-to-dialog").getByRole("button", { name: "Cancel" }).tap();
    // In List the tick boxes wait for Select.
    await small.getByTestId("view-list").tap();
    await expect(small.getByRole("checkbox", { name: "Select Ada Fernsby" })).toBeHidden();
    await small.getByTestId("select-toggle").tap();
    await expect(small.getByRole("checkbox", { name: "Select Ada Fernsby" })).toBeVisible();
    await expect.poll(besideSwitch).toBeLessThan(8);
    // The rating sits beside the name or below it, never over it.
    const row = small.getByTestId("candidate-row").filter({ hasText: "Ada Fernsby" });
    const nameBox = (await row.getByRole("link", { name: "Ada Fernsby" }).boundingBox())!;
    const ratingBox = (await row.getByText("Top candidate").last().boundingBox())!;
    expect(nameBox.x + nameBox.width <= ratingBox.x || nameBox.y + nameBox.height <= ratingBox.y).toBe(true);
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/list-390-select.png`, animations: "disabled" });
    // A long name is never covered, at 390 or 360, ticking or not, and the toolbar stays two lines.
    const long = "Bartholomew Featherstonehaugh-Montgomery";
    await pool.query(`UPDATE person SET name = $1 WHERE name = 'Ada Fernsby'`, [long]);
    for (const width of [390, 360]) {
      await small.setViewportSize({ width, height: 844 });
      for (const selecting of [false, true]) {
        await small.goto(roleUrl);
        await expect(add).toBeVisible();
        if (selecting) await small.getByTestId("select-toggle").tap();
        await expect.poll(besideSwitch).toBeLessThan(8);
        const longRow = small.getByTestId("candidate-row").filter({ hasText: long });
        const name = (await longRow.getByRole("link", { name: long }).boundingBox())!;
        for (const other of [longRow.getByText("Top candidate").last(), longRow.getByRole("button", { name: `Actions for ${long}` })]) {
          const box = (await other.boundingBox())!;
          expect(name.x + name.width <= box.x || name.y + name.height <= box.y).toBe(true);
        }
        // It gets the room it needs: at most three lines, not a sliver.
        expect(name.height).toBeLessThanOrEqual(64);
        expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (SHOTS) await small.screenshot({ path: `${SHOTS}/list-${width}-long-name${selecting ? "-select" : ""}.png`, animations: "disabled" });
      }
    }
    await phone.close();
  } finally {
    await pool.end();
  }
});
