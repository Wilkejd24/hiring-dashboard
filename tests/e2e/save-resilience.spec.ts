import { readFile } from "node:fs/promises";
import { expect, test, type Page, type Route } from "@playwright/test";
import { Pool } from "pg";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";

/**
 * Save resilience (fix/save-resilience): a page opened before a deploy calls a
 * Server Action the new version no longer has. Next answers 404 with
 * `x-nextjs-action-not-found: 1`; the setup step says the app was updated,
 * offers Reload, and the typed text comes back after the reload with a quiet
 * "Restored your unsaved changes" note and Discard. A successful save clears it.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const ROLE = "Save Resilience Coordinator";
const UPDATED = "The app was just updated. Your changes are kept — reload to save them.";
const DESCRIPTION = "## About the role\n\nA long description the hiring manager typed for twenty minutes.\n\n- Leads the welcome team\n- Works Sundays";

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

/** Answers every Server Action call the way Next does for an action id the server does not know (a newer deploy). */
async function staleActions(route: Route) {
  if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
    await route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" }, body: "Server action not found." });
    return;
  }
  await route.continue();
}

test("a save after an app update keeps the typed text, restores it after Reload, and clears it once saved", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);

  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/roles\/[0-9a-f-]+\/setup$/);
  const roleId = page.url().match(/\/roles\/([0-9a-f-]+)\/setup$/)![1];
  const step = page.getByTestId("setup-step");

  // Step 2 (Application): type the long description, then the app is "updated" under the open page.
  await page.goto(`/roles/${roleId}/setup?step=2`);
  await expect(step.getByTestId("restored-note")).toHaveCount(0);
  await page.getByLabel("Take applications online").check();
  await page.getByLabel("Location", { exact: true }).fill("Main campus");
  await page.locator("#role-public-description").fill(DESCRIPTION);
  await page.route(`**/roles/${roleId}/setup**`, staleActions);
  await page.getByRole("button", { name: "Save and continue" }).click();

  // The honest message with a Reload button, not "check your connection"; the step stays put.
  const problem = step.getByTestId("save-problem");
  await expect(problem).toContainText(UPDATED);
  await expect(problem).toHaveAttribute("data-kind", "updated");
  await expect(step).not.toContainText("Check your connection");
  await expect(page).toHaveURL(/step=2/);

  // Reload (the new version: no more stale actions): no "leave site?" prompt, and the text is back.
  await page.unroute(`**/roles/${roleId}/setup**`);
  let prompted = false;
  page.on("dialog", (dialog) => {
    prompted = true;
    void dialog.accept();
  });
  await Promise.all([page.waitForEvent("load"), problem.getByRole("button", { name: "Reload" }).click()]);
  expect(prompted).toBe(false);
  await expect(step.getByTestId("restored-note")).toContainText("Restored your unsaved changes.");
  await expect(page.locator("#role-public-description")).toHaveValue(DESCRIPTION);
  await expect(page.getByLabel("Take applications online")).toBeChecked();
  await expect(page.getByLabel("Location", { exact: true })).toHaveValue("Main campus");
  await expect(step.getByTestId("description-count")).toContainText(String(DESCRIPTION.length));

  // Saving now works; the kept copy is gone, so a fresh load shows the saved text and no note.
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/step=3/);
  await page.goto(`/roles/${roleId}/setup?step=2`);
  await expect(page.locator("#role-public-description")).toHaveValue(DESCRIPTION);
  await expect(step.getByTestId("restored-note")).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hd-staff-draft:")))).toEqual([]);

  // Step 1 (Details): a kept change can be discarded, back to the saved title.
  await page.goto(`/roles/${roleId}/setup?step=1`);
  await page.getByLabel("Title", { exact: true }).fill(`${ROLE} (unsaved)`);
  await page.route(`**/roles/${roleId}/setup**`, staleActions);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(step.getByTestId("save-problem")).toContainText(UPDATED);
  await page.unroute(`**/roles/${roleId}/setup**`);
  await Promise.all([page.waitForEvent("load"), step.getByTestId("save-problem").getByRole("button", { name: "Reload" }).click()]);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(`${ROLE} (unsaved)`);
  await step.getByTestId("restored-note").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(ROLE);
  await expect(step.getByTestId("restored-note")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(ROLE);
  await expect(step.getByTestId("restored-note")).toHaveCount(0);

  // A dropped connection keeps the network wording (no Reload button).
  await page.getByLabel("Title", { exact: true }).fill(`${ROLE} offline`);
  await page.route(`**/roles/${roleId}/setup**`, (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort("internetdisconnected") : route.continue(),
  );
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(step.getByTestId("save-problem")).toHaveAttribute("data-kind", "network");
  await expect(step.getByTestId("save-problem")).toContainText("Check your connection");
  await expect(step.getByTestId("save-problem").getByRole("button", { name: "Reload" })).toHaveCount(0);
  await page.unroute(`**/roles/${roleId}/setup**`);

  // Someone else saves the role: the copy kept here is now older, so it is offered and the saved title stays.
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const colleagueSaves = async (title: string) => {
    await pool.query(`UPDATE role SET title = $1, updated_at = now() WHERE id = $2`, [title, roleId]);
    page.removeAllListeners("dialog");
    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
  };
  const title = page.getByLabel("Title", { exact: true });
  const offer = step.getByTestId("older-copy-note");
  await colleagueSaves("Newer title");
  await expect(offer).toContainText(/You have unsaved changes from .+\./);
  await expect(title).toHaveValue("Newer title");
  await expect(step.getByTestId("restored-note")).toHaveCount(0);
  // It is still offered after another load, and typing meanwhile doesn't replace it.
  await title.fill("Typed meanwhile");
  await colleagueSaves("Newer still");
  await expect(title).toHaveValue("Newer still");
  await expect(offer).toBeVisible();
  // Two copies wait, newest first: restore it, then discard the one behind it.
  await offer.getByRole("button", { name: "Restore" }).click();
  await expect(title).toHaveValue("Typed meanwhile");
  await offer.getByRole("button", { name: "Discard" }).click();
  await expect(offer).toHaveCount(0);
  await expect(title).toHaveValue("Typed meanwhile");
  // What was restored now sits on the latest save, so it comes back by itself.
  await page.reload();
  await expect(title).toHaveValue("Typed meanwhile");
  await expect(step.getByTestId("restored-note")).toBeVisible();
  await expect(offer).toHaveCount(0);
  await pool.end();

  await context.close();
});
