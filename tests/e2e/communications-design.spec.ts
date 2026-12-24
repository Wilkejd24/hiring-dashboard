import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays, dayInWeek, weekStart } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 22.7: the lead works through a request's design: copies the brief and sends it, asks the asker to check
 * the facts on a draft, reads what they say on a phone, and marks it done. Drafts are approved with the design team, not here. Then design for something on the plan. Made-up people and events.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "priya.design.e2e@example.org";
const ASKER = "noel.design.e2e@example.org";
const SHOTS = process.env.SHOTS;

async function emailsTo(address: string): Promise<{ to: string; text: string }[]> {
  try {
    return (await readFile(E2E_EMAIL_FILE, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
      .filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function signedIn(browser: Browser, email: string, phone: boolean): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("a sign-in link is on its way");
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
  return page;
}

const settled = (page: Page) => expect(page.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
/** Buttons fade between their colors; what is read or drawn halfway is neither light nor dark. */
const mode = async (page: Page, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
};
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  await expectNoSeriousA11yIssues(page);
  // Again in dark mode, which follows the device (story 19.11).
  await mode(page, "dark");
  await expectNoSeriousA11yIssues(page);
  await mode(page, "light");
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};

test("the lead briefs the design team and follows the work", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Priya Nand", true],
    [ASKER, "Noel Brandt", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access) VALUES ($1, $2, $3, true, 'staff', true, $4) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  const idOf = async (email: string) => (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email])).rows[0]!.id;
  const [leadId, askerId] = [await idOf(LEAD), await idOf(ASKER)];
  await pool.query(`INSERT INTO communication_settings (id, open_to, design_url, updated_by) VALUES (1, 'everyone', 'https://design.example.org/new', $1)`, [leadId]);
  const today = churchDate(new Date());
  const sunday = dayInWeek(weekStart(today), 0);

  // Asked for and answered yes; communication-requests.spec.ts walks that part.
  const requestId = uuidv7();
  const answers = {
    needs: ["design"], when: "date", time: "5:00 PM", place: "Fellowship hall", readOver: true,
    text: { size: "event", made: "A slide and a picture for social.", seen: "Neighbors who are new here. Feel welcome, and come hungry.", words: "Trivia Night. 5:00 PM. Fellowship hall." },
    lists: { used: ["Slides", "Social"], look: ["Bold", "Playful"] },
  };
  await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, on_date, state, handled_by, answers, answer_seen_at) VALUES ($1, $2, 'Trivia Night', 'Families', $3, 'accepted', $4, $5, now())`, [requestId, askerId, addDays(sunday, 54), leadId, answers]);
  await pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id, due_on) VALUES ($1, $2, 'design', $3, $4)`, [uuidv7(), requestId, leadId, addDays(sunday, 47)]);
  const request = `/communications/requests/${requestId}`;

  const desk = await signedIn(browser, LEAD, false);
  const phone = await signedIn(browser, ASKER, true);
  const card = desk.getByTestId("design-card");
  const whole = async (page: Page, name: string, width: number) => {
    if (!SHOTS) return;
    await settled(page);
    const before = page.viewportSize()!;
    await page.setViewportSize({ width, height: 900 });
    const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 160);
    await page.setViewportSize({ width, height: Math.ceil(height) });
    await page.screenshot({ path: `${SHOTS}/built-design-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    await mode(page, "dark");
    await page.screenshot({ path: `${SHOTS}/built-design-${name}-dark.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    await mode(page, "light");
    await page.setViewportSize(before);
  };

  // The brief, in the asker's words, one copy button each.
  await desk.goto("/communications/to-do", { waitUntil: "networkidle" });
  await expect(desk).toHaveURL(/\/communications\/requests$/);
  await expect(desk.getByTestId("next-row")).toContainText("Send the design");
  await a11y(desk);
  await desk.getByTestId("next-row").getByRole("link", { name: "Trivia Night" }).first().click();
  await expect(card.getByTestId("brief-rows")).toContainText("Trivia Night. 5:00 PM. Fellowship hall.");
  await expect(card.getByTestId("brief-rows")).toContainText("1920x1080, 1080x1080 square");
  await expect(card.getByTestId("brief-rows")).toContainText("Not answered yet: Is the text final?");
  await expect(card.getByRole("link", { name: /Open their form/ })).toHaveAttribute("rel", "noopener");
  await desk.waitForLoadState("networkidle");
  await card.getByRole("button", { name: "Copy: Title" }).click();
  await expect(desk.getByTestId("saved-message")).toContainText("Copied");
  expect(await desk.evaluate(() => navigator.clipboard.readText())).toBe("Trivia Night");
  await a11y(desk);
  await whole(desk, "to-send-desktop", 1280);
  await whole(desk, "to-send-phone", 390);
  await desk.setViewportSize({ width: 320, height: 640 });
  expect(await noHorizontalScroll(desk)).toBe(true);
  await desk.setViewportSize({ width: 1280, height: 800 });

  await card.getByRole("link", { name: "Edit the brief" }).click();
  await expect(desk.getByRole("heading", { name: "Design brief", level: 1 })).toBeVisible();
  await expect(desk.getByLabel("Title")).toHaveValue("Trivia Night");
  await desk.waitForLoadState("networkidle");
  await desk.getByRole("group", { name: "Is the text final?" }).getByRole("radio", { name: "Yes" }).check();
  await desk.getByRole("group", { name: "Do you need stock photos?" }).getByRole("radio", { name: "No" }).check();
  await a11y(desk);
  await desk.getByRole("button", { name: "Save" }).click();
  await expect(desk).toHaveURL(new RegExp(`${request}$`));
  await expect(card).not.toContainText("Is the text final? ·");

  await card.getByRole("button", { name: "I sent it" }).click();
  await expect(card.getByText(/^Due /)).toBeVisible();
  await expect(card).toContainText("approve them with the design team");
  await a11y(desk);
  await whole(desk, "sent-desktop", 1280);
  const askFacts = async (link: string) => {
    await card.getByRole("button", { name: /^Ask Noel Brandt/ }).click();
    await card.getByLabel("Link to the draft").fill(link);
    await card.getByRole("button", { name: "Ask Noel Brandt", exact: true }).click();
  };
  await askFacts("files.example.org");
  await expect(card.getByRole("alert")).toContainText("starting with https://");
  await card.getByLabel("Link to the draft").fill("https://files.example.org/draft-1");
  await card.getByRole("button", { name: "Ask Noel Brandt", exact: true }).click();
  await expect(card.getByTestId("facts")).toContainText("Noel Brandt hasn’t checked the facts yet.");

  // The asker, on a phone: from Home to one small question.
  await phone.goto("/", { waitUntil: "networkidle" });
  await phone.getByTestId("home-communications").filter({ hasText: "Check the draft: Trivia Night" }).getByRole("link").first().click();
  const check = phone.getByTestId("check-draft");
  await expect(check).toContainText("Are the facts right?");
  await expect(phone.getByTestId("design-card")).toHaveCount(0);
  await a11y(phone);
  expect(await noHorizontalScroll(phone)).toBe(true);
  await whole(phone, "check-phone", 390);
  await phone.waitForLoadState("networkidle");
  await check.getByRole("button", { name: "Something is wrong" }).click();
  await check.getByRole("button", { name: "Tell communications" }).click();
  await expect(check.getByRole("alert")).toContainText("Say what is wrong.");
  await check.getByLabel("What is wrong?").fill("It starts at 6:00, not 5:00.");
  await check.getByRole("button", { name: "Tell communications" }).click();
  await expect(check).toContainText("You said something is wrong");

  // The lead reads it, asks about a newer draft, and marks it done.
  await desk.goto("/", { waitUntil: "networkidle" });
  await expect(desk.getByTestId("home-communications").filter({ hasText: "Design: Trivia Night" })).toContainText("something is wrong");
  await desk.goto(request, { waitUntil: "networkidle" });
  await expect(card.getByTestId("facts")).toContainText("It starts at 6:00, not 5:00.");
  await a11y(desk);
  await whole(desk, "facts-desktop", 1280);
  await askFacts("https://files.example.org/draft-2");
  await expect(card.getByTestId("facts")).toContainText("hasn’t checked");
  await phone.goto(request, { waitUntil: "networkidle" });
  await check.getByRole("button", { name: "Yes, they’re right" }).click();
  await expect(check).toContainText("You said the facts are right.");
  await desk.reload({ waitUntil: "networkidle" });
  await expect(card.getByTestId("facts")).toContainText("Noel Brandt says the facts are right.");
  await card.getByRole("button", { name: "It’s done" }).click();
  await card.getByLabel(/Link to the finished files/).fill("https://files.example.org/final");
  await card.getByRole("button", { name: "Mark it done" }).click();
  await expect(card.getByRole("button", { name: "Not done yet" })).toBeVisible();
  await a11y(desk);
  await phone.goto(request, { waitUntil: "networkidle" });
  await expect(phone.getByTestId("being-made")).toContainText("Done");
  await expect(phone.getByTestId("being-made").getByRole("link", { name: /Open it/ })).toHaveAttribute("href", "https://files.example.org/final");
  await expect(check).toHaveCount(0);

  // Something more to make, and taken off again.
  await desk.getByRole("button", { name: "Add to this" }).click();
  await desk.getByRole("group", { name: "What to add" }).getByRole("button", { name: "Video" }).click();
  const video = desk.getByTestId("job").filter({ hasText: "Video" });
  await video.getByRole("button", { name: /^Remove\s*: Video$/ }).click();
  await video.getByRole("button", { name: "Yes, remove" }).click();
  await expect(video).toHaveCount(0);

  // Something already on the plan: its design starts a request, and its places say where the design is.
  await desk.goto("/communications/add", { waitUntil: "networkidle" });
  await desk.getByLabel("What is it?").fill("Winter retreat");
  await desk.getByLabel("Date", { exact: true }).fill(addDays(sunday, 40));
  await desk.locator("input[name=level]").nth(2).check();
  await desk.getByRole("button", { name: "Add it" }).click();
  await expect(desk).toHaveURL(/added=1/);
  const item = desk.url().replace(/\?.*/, "");
  await desk.waitForLoadState("networkidle");
  await desk.getByTestId("item-design").getByRole("button", { name: "This needs design" }).click();
  await expect(desk).toHaveURL(/communications\/requests\//);
  await expect(desk.getByRole("heading", { level: 1, name: "Winter retreat" })).toBeVisible();
  await desk.waitForLoadState("networkidle");
  await card.getByRole("button", { name: "I sent it" }).click();
  await expect(card.getByText(/^Due /)).toBeVisible();
  await desk.goto(item, { waitUntil: "networkidle" });
  await expect(desk.locator('[data-testid="item-place"][data-place="Lobby slides"]')).toContainText("With design");
  await expect(desk.getByTestId("item-design").getByRole("link", { name: "Open the design" })).toBeVisible();
  await a11y(desk);

  // The one list: what waits for an answer, what is next, what is with the design team, and what is finished.
  await pool.query(`INSERT INTO communication_request (id, requested_by, what, audience, on_date, answers) VALUES ($1, $2, 'Sign for the kids hallway', 'Families', $3, $4)`, [uuidv7(), askerId, addDays(sunday, 20), answers]);
  await desk.goto("/communications/requests", { waitUntil: "networkidle" });
  await expect(desk.getByTestId("requests-waiting")).toContainText("Sign for the kids hallway");
  await expect(desk.getByTestId("with-design")).toContainText("Winter retreatSent");
  await expect(desk.getByTestId("done-this-month")).toContainText("Trivia Night");
  const next = desk.getByTestId("next-row").filter({ hasText: "Winter retreat" }).first();
  await expect(next).toContainText("more after this");
  await expect(desk.getByRole("group", { name: "Show" }).getByRole("link", { name: "Everything" })).toHaveAttribute("aria-current", "page");
  await a11y(desk);
  await whole(desk, "list-desktop", 1280);
  await whole(desk, "list-phone", 390);
  const before = await next.textContent();
  await next.getByRole("button", { name: /^Mark ready/ }).click();
  await expect(desk.getByTestId("next-row").filter({ hasText: before! })).toHaveCount(0);
  await desk.getByRole("group", { name: "Show" }).getByRole("link", { name: "My jobs" }).click();
  await expect(desk).toHaveURL(/show=jobs/);
  await expect(desk.getByTestId("requests-waiting")).toHaveCount(0);
  await a11y(desk);
  await desk.getByRole("group", { name: "Show" }).getByRole("link", { name: "I asked for" }).click();
  await expect(desk.getByTestId("my-request").filter({ hasText: "Winter retreat" })).toContainText("Design");
  await a11y(desk);

  // Every entry of the bar fits on the narrowest phone.
  await desk.setViewportSize({ width: 320, height: 640 });
  await desk.goto("/communications/requests", { waitUntil: "networkidle" });
  expect(await noHorizontalScroll(desk)).toBe(true);
  await a11y(desk);

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
