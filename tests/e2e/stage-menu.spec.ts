import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 17.3: the ⋯ menu on a list row and board card, and rating from the list. */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const HM_EMAIL = "mia.menu@example.org";
const ROLE = "Menu Welcome Coordinator";
/** Set to a folder to also write the screenshots for the hiring manager. */
const SHOTS = process.env.MENU_SHOTS;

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

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test("a row's menu opens the candidate page's dialogs over the list, and the rating changes in place", async ({ browser }) => {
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
      `INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, 'Mia Menu', $2, true, 'hiring_manager', true, 'manage') ON CONFLICT (email) DO NOTHING`,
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
    for (const [name, email] of [["Fern Oakley", "fern.oakley@example.org"], ["Gil Hartwell", "gil.hartwell@example.org"], ["Hana Voss", ""], ["Ivo Penrose", "ivo.penrose@example.org"]]) {
      await page.goto(roleUrl);
      await page.getByRole("button", { name: "+ Add candidate" }).click();
      const dialog = page.getByTestId("add-candidate-dialog");
      await dialog.getByLabel("Name").fill(name);
      if (email) await dialog.getByLabel("Email address").fill(email);
      if (name === "Fern Oakley") await dialog.getByLabel("Resume").setInputFiles({ name: "Fern Oakley resume.pdf", mimeType: "application/pdf", buffer: PDF });
      await dialog.getByRole("button", { name: "Add candidate" }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    }
    const one = async <T,>(sql: string, name: string) => (await pool.query(sql, [name])).rows[0] as T;
    const applicationOf = (name: string) =>
      one<{ rating: string | null; outcome: string | null; stage_id: string }>(`SELECT a.rating, a.outcome, a.stage_id FROM application a JOIN person p ON p.id = a.person_id WHERE p.name = $1`, name);
    const archivedOf = async (name: string) => (await one<{ archived: boolean }>(`SELECT archived_at IS NOT NULL AS archived FROM person WHERE name = $1`, name)).archived;
    const messages = async () => (await pool.query(`SELECT count(*)::int AS n FROM message WHERE to_email ~ '^(fern|gil|ivo)\\.'`)).rows[0].n as number;

    await page.goto(roleUrl);
    const rows = page.getByTestId("candidate-row");
    await expect(rows).toHaveCount(4);
    const row = (name: string) => rows.filter({ hasText: name });
    const actions = (name: string) => page.getByRole("button", { name: `Actions for ${name}` });
    const menu = page.getByTestId("row-menu");
    const item = (label: string) => menu.getByRole("menuitem", { name: label });
    const pick = async (name: string, label: string) => {
      await actions(name).click();
      await item(label).click();
    };

    // Only what applies: no Message without an address, no resume item without a resume.
    await actions("Fern Oakley").click();
    await expect(menu.getByRole("menuitem")).toHaveText(["Message", "Add note", "Schedule interview", "Move to stage", "View resume", "Decline…", "Remove…"]);
    await expectNoSeriousA11yIssues(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-1280.png`, animations: "disabled" });
    await page.keyboard.press("Escape");
    await actions("Hana Voss").click();
    await expect(menu.getByRole("menuitem")).toHaveText(["Add note", "Schedule interview", "Move to stage", "Decline…", "Remove…"]);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(roleUrl);

    // Keyboard: open, move through the items, close, and focus comes back.
    await actions("Gil Hartwell").focus();
    await page.keyboard.press("Enter");
    await expect(item("Message")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("Add note")).toBeFocused();
    await page.keyboard.press("End");
    await expect(item("Remove…")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("Message")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(actions("Gil Hartwell")).toBeFocused();

    // Each item opens the candidate page's own dialog, over the list.
    await pick("Fern Oakley", "Add note");
    const note = page.getByTestId("note-dialog");
    await note.getByRole("textbox").fill("Warm on the phone.");
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByTestId("saved-message")).toContainText("Note saved");
    await expect(actions("Fern Oakley")).toBeFocused();
    await pick("Fern Oakley", "Message");
    await expect(page.getByTestId("send-message-dialog")).toContainText("fern.oakley@example.org");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("send-message-dialog")).toHaveCount(0);
    await pick("Fern Oakley", "View resume");
    await expect(page.getByTestId("document-viewer")).toBeVisible();
    await page.getByTestId("document-viewer").getByRole("button", { name: "Close" }).click();
    await pick("Fern Oakley", "Schedule interview");
    await expect(page.getByTestId("schedule-interview-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("schedule-interview-dialog")).toHaveCount(0);
    const first = (await applicationOf("Fern Oakley")).stage_id;
    await pick("Fern Oakley", "Move to stage");
    await page.getByTestId("move-to-dialog").getByRole("button").nth(1).click();
    await page.getByTestId("move-dialog").getByRole("button", { name: "Move", exact: true }).click();
    await expect(page.getByTestId("saved-message")).toContainText("Moved Fern Oakley to");
    await expect.poll(async () => (await applicationOf("Fern Oakley")).stage_id).not.toBe(first);
    await expect(page).toHaveURL(roleUrl);

    // Rating in place. Sorted by rating, the row stays where it is until the next refresh.
    await page.goto(`${roleUrl}?sort=rating`);
    await expect(rows).toHaveCount(4);
    const order = () => rows.locator("td:first-child a").allTextContents();
    const before = await order();
    const last = before[before.length - 1];
    await page.getByLabel(`Rating for ${last}`).selectOption("top_candidate");
    await expect(row(last)).toContainText("Top candidate");
    await expect.poll(async () => (await applicationOf(last)).rating).toBe("top_candidate");
    await expect(page.getByLabel(`Rating for ${last}`)).toBeEnabled();
    expect(await order()).toEqual(before);
    await page.reload();
    await expect.poll(order).not.toEqual(before);

    // Refused: the old rating comes back with a plain message.
    await pool.query(`UPDATE "user" SET app_role = 'interviewer' WHERE email = $1`, [HM_EMAIL]);
    await page.getByLabel("Rating for Gil Hartwell").selectOption("maybe");
    await expect(row("Gil Hartwell").getByRole("alert")).toContainText("Rating not saved.");
    await expect(page.getByLabel("Rating for Gil Hartwell")).toHaveValue("");
    await pool.query(`UPDATE "user" SET app_role = 'hiring_manager' WHERE email = $1`, [HM_EMAIL]);

    // Remove, the first way: decline. Nothing is sent unless someone chooses to send.
    await page.goto(roleUrl);
    await pick("Gil Hartwell", "Remove…");
    const remove = page.getByTestId("remove-dialog");
    await remove.getByRole("button", { name: /No longer being considered/ }).click();
    const move = page.getByTestId("move-dialog");
    await expect(move.getByLabel("Add to the decision batch")).toBeChecked();
    await move.getByLabel("Reason").fill("Took another job.");
    await move.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(move).toBeHidden();
    await expect(rows).toHaveCount(3);
    expect((await applicationOf("Gil Hartwell")).outcome).toBe("declined");
    expect(await archivedOf("Gil Hartwell")).toBe(false);
    expect(await messages()).toBe(0);

    // Without an address there is nothing to send, and the dialog says so.
    await pick("Hana Voss", "Decline…");
    await expect(move.getByTestId("decline-no-email")).toBeVisible();
    await expect(move.getByTestId("decline-tell")).toHaveCount(0);
    await move.getByRole("button", { name: "Cancel" }).click();

    // The second way: added by mistake. Archived, with Undo.
    await pick("Ivo Penrose", "Remove…");
    await remove.getByRole("button", { name: /Added by mistake/ }).click();
    const archive = page.getByTestId("archive-dialog");
    await expect(archive).toContainText("hides Ivo Penrose from every role they applied for");
    await archive.getByRole("button", { name: "Archive", exact: true }).click();
    const undo = page.getByTestId("undo-archive");
    await expect(undo).toContainText("Ivo Penrose archived.");
    await expect(rows).toHaveCount(2);
    expect(await archivedOf("Ivo Penrose")).toBe(true);
    await undo.getByRole("button", { name: "Undo" }).click();
    await expect(rows).toHaveCount(3);
    expect(await archivedOf("Ivo Penrose")).toBe(false);

    // An ended application offers nothing its state refuses, and Remove only the archive.
    await page.getByTestId("showing-summary").click();
    await page.getByTestId("stage-chip").filter({ hasText: /^All/ }).click();
    await expect(rows).toHaveCount(4);
    await actions("Gil Hartwell").click();
    await expect(menu.getByRole("menuitem")).toHaveText(["Message", "Add note", "Remove…"]);
    await item("Remove…").click();
    await expect(remove.getByRole("button", { name: /No longer being considered/ })).toHaveCount(0);
    await remove.getByRole("button", { name: "Cancel" }).click();
    expect(await messages()).toBe(0);

    // Choosing Send is the only way a message goes: it waits five minutes, as from the profile.
    await pick("Ivo Penrose", "Decline…");
    await move.getByLabel("Send the decision message now").check();
    await expect(move.getByLabel("Message", { exact: true })).not.toHaveValue("");
    await move.getByLabel("Reason").fill("Role filled.");
    await move.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(page.getByTestId("saved-message")).toContainText("goes in 5 minutes");
    await expect.poll(messages).toBe(1);

    // Board and phone.
    await page.getByTestId("view-board").click();
    await actions("Fern Oakley").click();
    await expect(item("View resume")).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-board-1280.png`, animations: "disabled" });
    await page.keyboard.press("Escape");
    await page.getByTestId("view-list").click();

    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await context.storageState() });
    const small = await phone.newPage();
    await small.goto(roleUrl);
    const button = small.getByRole("button", { name: "Actions for Fern Oakley" });
    await expect(button).toBeVisible();
    const size = (await button.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    await button.tap();
    await expect(small.getByTestId("row-menu")).toBeVisible();
    const box = (await small.getByTestId("row-menu").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await expect(small).toHaveURL(roleUrl);
    expect(await small.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    if (SHOTS) await small.screenshot({ path: `${SHOTS}/menu-390.png`, animations: "disabled" });
    await phone.close();
  } finally {
    await pool.end();
  }
});
