import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_ADMIN_EMAIL, E2E_DATABASE_URL } from "../../playwright.config";
import { recordHireDialog, startDateIn } from "./hired-dialog";
import { openOnboarding } from "./open-onboarding";
import { addCandidate, newOpenRole } from "./open-role-candidate";
import { signIn } from "./sign-in-by-link";

/** Stories 26.9 and 26.10: only the steps that fit, and what we gave a new hire. Synthetic people only. */

const HM_EMAIL = "olive.gave.hm@example.org";

test("start with the church's list, tick what we gave, name their account and untick it", async ({ browser }) => {
  test.setTimeout(200_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  const addUser = async (name: string, email: string, role = "interviewer", onboarding = "off") =>
    (await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, onboarding_level) VALUES ($1, $2, $3, true, $4, true, $5) RETURNING id`, [uuidv7(), name, email, role, onboarding])).rows[0].id as string;
  try {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, E2E_ADMIN_EMAIL);
    const roleUrl = await newOpenRole(page, "Youth director");
    await addCandidate(page, roleUrl, "Jordan Madeup", "jordan.gave@example.org");
    await recordHireDialog(page, { closeRole: false, startDate: startDateIn(1) });
    await page.getByTestId("decision-prompt").getByRole("button", { name: "Not now" }).click();
    const person = await openOnboarding(page);
    const personUrl = page.url();

    // 26.9: the count the dialog says is the count of steps made.
    await person.getByRole("button", { name: "Start onboarding…" }).click();
    const start = page.locator("[data-testid=onboarding-start-dialog][open]");
    await start.getByLabel("Template").selectOption({ label: "Staff starting" });
    const said = Number((await start.getByTestId("fit-count").textContent())!.match(/\d+/)![0]);
    await start.getByRole("button", { name: "Start onboarding" }).click();
    await expect(page.getByTestId("new-hire-bar")).toHaveAttribute("aria-label", new RegExp(`of ${said} tasks done`));
    await expect(person).toContainText("employee, full time");

    // 26.10: ticked with a note, it shows under "What we gave".
    const card = page.getByTestId("what-we-gave");
    const keys = card.getByTestId("given").filter({ hasText: "Keys and fob" });
    await keys.getByRole("button", { name: "Tick Keys and fob" }).click();
    const give = page.locator("[data-testid=onboarding-give-dialog][open]");
    await give.getByLabel("Note").fill("2 keys and a fob");
    await give.getByRole("button", { name: "Mark done" }).click();
    await expect(keys).toContainText("2 keys and a fob");

    // Their account is named, and their page in Settings has the same line.
    const account = await addUser("Jordan Madeup", "jordan.gave@example.org");
    await page.reload();
    await card.getByRole("button", { name: "That’s Jordan" }).click();
    await expect(card.getByLabel("Jordan’s portal account")).toHaveValue(account);
    const theirs = page.getByTestId("possession").filter({ hasText: "Keys and fob" });
    await page.goto(`/settings/users/${account}`);
    await page.getByText("What Jordan has").first().click();
    await expect(theirs).toContainText("2 keys and a fob");

    // Unticked, it is off both.
    await page.goto(personUrl);
    await card.getByRole("button", { name: "Untick Keys and fob" }).click();
    await expect(card.getByRole("button", { name: "Tick Keys and fob" })).toBeVisible();
    await page.goto(`/settings/users/${account}`);
    await page.getByText("What Jordan has").first().click();
    await expect(theirs).not.toContainText("2 keys and a fob");

    // The line above the name says what the menu says: only who sees leavings is told there are any.
    await page.goto(personUrl);
    await expect(person.getByRole("link", { name: "Starting and leaving" })).toBeVisible();
    await addUser("Olive Onboard", HM_EMAIL, "hiring_manager", "manage");
    const other = await (await browser.newContext()).newPage();
    await signIn(other, HM_EMAIL);
    await other.goto(personUrl);
    await expect(other.getByTestId("new-hire").getByRole("link", { name: "New hires" })).toBeVisible();
    await expect(other.getByText("Starting and leaving")).toHaveCount(0);
  } finally {
    await pool.end();
  }
});
