import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";
import { signIn } from "./sign-in-by-link";

/**
 * Story 22.15: the lead has AI draft the brief, answers one of its questions, drafts again, asks the asker the
 * rest, saves and copies. The draft comes from the fake writer. Made-up people and words.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "priya.draft.e2e@example.org";
const ASKER = "noel.draft.e2e@example.org";
const SHOTS = process.env.SHOTS;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

async function signedIn(browser: Browser, email: string, phone: boolean): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? PHONE : DESKTOP, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  await signIn(page, email);
  return page;
}

/** Buttons fade between their colors; what is read or drawn halfway is neither light nor dark. */
const mode = async (page: Page, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
};
const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
const check = async (page: Page) => {
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yIssues(page);
  await mode(page, "dark");
  await expectNoSeriousA11yIssues(page);
  await mode(page, "light");
};
const picture = async (page: Page, name: string, dark = false) => {
  if (!SHOTS) return;
  await settled(page);
  const before = page.viewportSize()!;
  const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 160);
  await page.setViewportSize({ width: before.width, height: Math.ceil(height) });
  if (dark) await mode(page, "dark");
  await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
  if (dark) await mode(page, "light");
  await page.setViewportSize(before);
};
const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};

test("the lead has the brief drafted, and asks what is missing", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Priya Nand", true],
    [ASKER, "Noel Brandt", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, $4, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  const idOf = async (email: string) => (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0]!.id;
  const [leadId, askerId] = [await idOf(LEAD), await idOf(ASKER)];
  await pool.query(`INSERT INTO communication_settings (id, design_url, updated_by) VALUES (1, 'https://design.example.org/new', $1)`, [leadId]);
  const sunday = dayInWeek(weekStart(churchDate(new Date())), 0);
  const answers = {
    needs: ["design"], when: "none", readOver: true,
    text: {
      make: "template", app: "canva", fills: "Office", dims: "Letter, both sides", designBy: addDays(sunday, 28), designWhy: "We print February that week",
      varies: "Every month: the name of the month, the dates and the events. Our name, address and service times stay.",
      about: "People take it home on Sunday and put it on the fridge. It should be easy to read, and make them want to come to something.",
    },
    lists: { pieces: ["calendar"], look: ["Warm", "Simple"] },
  };
  /** Asked for and answered yes, with its design to send. */
  const accepted = async (what: string) => {
    const id = uuidv7();
    await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, state, handled_by, answers, answer_seen_at) VALUES ($1, $2, $3, 'Everyone on Sunday', 'accepted', $4, $5, now())`, [id, askerId, what, leadId, answers]);
    await pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id, due_on) VALUES ($1, $2, 'design', $3, $4)`, [uuidv7(), id, leadId, addDays(sunday, 21)]);
    return `/communications/requests/${id}`;
  };
  const request = await accepted("Monthly printed calendar");
  const failing = await accepted("AI-FAIL calendar");

  const desk = await signedIn(browser, LEAD, false);
  const card = desk.getByTestId("design-card");
  const words = desk.getByLabel("What are you looking for?");
  const questions = desk.getByTestId("questions");

  // From the design card: the draft starts on the brief's page, and nothing is saved.
  await desk.goto(request, { waitUntil: "networkidle" });
  await expect(card.getByRole("link", { name: "Draft the brief with AI" })).toBeVisible();
  await check(desk);
  await picture(desk, "built-start");
  await card.getByRole("link", { name: "Draft the brief with AI" }).click();
  await expect(desk.getByText("AI draft. Check every line before saving.")).toBeVisible();
  await expect(words).toHaveValue(/^The job: AI draft/);
  await expect(desk.getByLabel("Title")).toHaveValue("Monthly printed calendar");
  await expect(desk.getByText("Word for word from the request").first()).toBeVisible();

  // One question answered, and drafted again with it.
  await questions.getByLabel("What goes on the back?").fill("More events. No ads.");
  await questions.getByRole("button", { name: "Draft again with these" }).click();
  await expect(words).toHaveValue(/What goes on the back\? More events\. No ads\./);
  await check(desk);
  await picture(desk, "built-draft");
  await picture(desk, "built-draft-dark", true);

  // Put back, then draft once more.
  await desk.getByRole("button", { name: "Put back what was here" }).click();
  await expect(words).toHaveValue(/^Make: Calendar or schedule/);
  await desk.getByRole("button", { name: "Draft the brief with AI" }).click();
  await expect(words).toHaveValue(/^The job: AI draft/);

  // The rest goes to the person who asked.
  await questions.getByRole("button", { name: "Ask Noel Brandt the rest" }).click();
  const ask = desk.getByTestId("ask-the-rest");
  await expect(ask.getByLabel("What do you need to know from Noel Brandt?")).toHaveValue("About how much has to fit?\nWhich logo and colors should they use?");
  await check(desk);
  await ask.getByRole("button", { name: "Send the question" }).click();
  await expect(desk.getByTestId("saved-message")).toContainText("Question sent");

  // Saved by a person, and copied.
  await settled(desk);
  await desk.getByRole("button", { name: "Save", exact: true }).click();
  await expect(desk).toHaveURL(new RegExp(`${request}$`));
  await expect(card.getByTestId("brief-rows")).toContainText("What goes on the back? More events. No ads.");
  await card.getByRole("button", { name: "Copy: What are you looking for?" }).click();
  await expect(desk.getByTestId("saved-message")).toContainText("Copied");
  expect(await desk.evaluate(() => navigator.clipboard.readText())).toContain("The job: AI draft");

  // A saved draft that someone would replace is asked about first.
  await desk.goto(`${request}/brief`, { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "Draft the brief with AI" }).click();
  await expect(desk.getByRole("dialog")).toContainText("Someone has changed this answer. You can put it back afterwards.");
  await check(desk);
  await desk.getByRole("button", { name: "Keep what’s here" }).click();
  await expect(desk.getByRole("dialog")).toBeHidden();

  // The asker, on a phone, sees the question on Home.
  const phone = await signedIn(browser, ASKER, true);
  await phone.goto("/", { waitUntil: "networkidle" });
  await phone.getByTestId("home-communications").filter({ hasText: "We have a question" }).getByRole("link").first().click();
  await expect(phone.getByText("About how much has to fit?")).toBeVisible();
  await check(phone);

  // A draft that fails leaves the brief as it was.
  await desk.goto(`${failing}/brief`, { waitUntil: "networkidle" });
  const was = await words.inputValue();
  await desk.getByRole("button", { name: "Draft the brief with AI" }).click();
  await expect(desk.getByRole("alert").filter({ hasText: "The draft didn’t work. Your brief is as it was." })).toBeVisible();
  await expect(desk.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(words).toHaveValue(was);
  await check(desk);

  // The draft on a phone, by the lead.
  await desk.setViewportSize(PHONE);
  await desk.goto(`${request}/brief`, { waitUntil: "networkidle" });
  await desk.getByRole("button", { name: "Draft the brief with AI" }).click();
  await desk.getByRole("button", { name: "Draft it" }).click();
  await expect(desk.getByText("AI draft. Check every line before saving.")).toBeVisible();
  await check(desk);
  await picture(desk, "built-phone");

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
