import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 22.3: staff ask for things on a phone, the lead puts one on the plan and says not this time to another, and
 * the askers see the answers. Made-up people and events. Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "harper.requests.e2e@example.org";
const STAFF = "quinn.requests.e2e@example.org";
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
const a11y = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  await settled(page);
  await expectNoSeriousA11yIssues(page);
};
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/built-requests-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
};

const clear = async (pool: Pool) => {
  for (const table of ["communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};

/** The bar at 320 px with one more tab, “To do” (story 22.2): every label on one line and nothing off the side. */
async function barFitsWithToDo(page: Page) {
  await page.setViewportSize({ width: 320, height: 640 });
  const bar = page.getByRole("navigation", { name: "Sections" });
  await expect(bar.getByRole("link", { name: "Requests" })).toBeVisible();
  const fits = await bar.locator("ul").evaluate((ul) => {
    const more = ul.children[1]!.cloneNode(true) as HTMLElement;
    more.querySelector("a")!.lastChild!.textContent = "To do";
    ul.insertBefore(more, ul.children[1]!);
    const oneLine = [...ul.querySelectorAll("a")].every((a) => {
      const words = document.createRange();
      words.selectNodeContents(a.lastChild!);
      return words.getClientRects().length === 1;
    });
    const result = { tabs: ul.children.length, oneLine, inside: ul.scrollWidth <= ul.clientWidth };
    return result;
  });
  expect(fits).toEqual({ tabs: 6, oneLine: true, inside: true });
  expect(await noHorizontalScroll(page)).toBe(true);
  await shot(page, "bar-320");
  await bar.locator("li").nth(1).evaluate((li) => li.remove());
  await page.setViewportSize({ width: 390, height: 844 });
}

test("staff ask on a phone, the lead answers, the askers see it", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, role, access] of [
    [LEAD, "Harper Lane", "admin", false],
    [STAFF, "Quinn Ellis", "staff", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access) VALUES ($1, $2, $3, true, $4, true, $5) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role, access]);
  }
  await pool.query("INSERT INTO communication_settings (id, open_to) VALUES (1, 'everyone')");
  const today = churchDate(new Date());

  const phone = await signedIn(browser, STAFF, true);
  const desk = await signedIn(browser, STAFF, false);

  const fill = async (page: Page, what: string, who: string, date: string | null, note = "") => {
    await page.getByLabel("What is it?").fill(what);
    await page.getByLabel("Who is it for?").fill(who);
    if (date) await page.getByLabel("Date", { exact: true }).fill(date);
    else await page.getByRole("radio", { name: "Not sure yet" }).check();
    await page.getByLabel("Anything else? (optional)").fill(note);
  };
  const ask = async (what: string, who: string, date: string | null, note = "") => {
    await phone.goto("/communications/requests/new", { waitUntil: "networkidle" });
    await fill(phone, what, who, date, note);
    await phone.getByRole("button", { name: "Send" }).click();
    await expect(phone).toHaveURL(/requests\?sent=1/);
    await expect(phone.getByTestId("my-request").filter({ hasText: what })).toContainText("Sent");
  };

  // From Home: the module, then the button.
  await phone.goto("/communications", { waitUntil: "networkidle" });
  await phone.getByRole("link", { name: "Ask for something" }).click();
  await expect(phone.getByRole("heading", { name: "Ask for something" })).toBeVisible();
  await fill(phone, "Neighbors Picnic", "Everyone on the block", addDays(today, 20), "We have the park booked.");
  await expect(phone.getByRole("status").filter({ hasText: "less than 6 weeks" })).toBeVisible();
  expect(await noHorizontalScroll(phone)).toBe(true);
  await a11y(phone);
  await phone.evaluate(() => window.scrollTo(0, 0));
  await shot(phone, "ask-phone");
  await desk.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await fill(desk, "Neighbors Picnic", "Everyone on the block", addDays(today, 20), "We have the park booked.");
  await shot(desk, "ask-desktop");
  await phone.getByRole("button", { name: "Send" }).click();
  await expect(phone).toHaveURL(/requests\?sent=1/);

  await ask("Winter Coat Swap", "Families", addDays(today, 70), "Drop-off in the lobby.");
  await ask("Parents Night Out", "Parents of young kids", addDays(today, 90));
  await ask("New coffee team", "Anyone who likes mornings", null);

  const lead = await signedIn(browser, LEAD, true);
  const leadDesk = await signedIn(browser, LEAD, false);
  // The fullest bar: a lead's, who also has Settings.
  await lead.goto("/communications", { waitUntil: "networkidle" });
  await barFitsWithToDo(lead);

  for (const [page, size] of [
    [lead, "phone"],
    [leadDesk, "desktop"],
  ] as const) {
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByTestId("home-communications")).toBeVisible();
    await expect(page.getByTestId("home-communications")).toContainText("4 requests waiting");
    await shot(page, `home-waiting-${size}`);
    await page.goto("/communications", { waitUntil: "networkidle" });
    await expect(page.getByTestId("waiting-request")).toHaveCount(4);
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await shot(page, `waiting-${size}`);
  }

  // Put one on the plan: Add is filled in from it.
  const putOnPlan = async (what: string) => {
    await lead.goto("/communications", { waitUntil: "networkidle" });
    await lead.getByRole("link", { name: new RegExp(`^Put it on the plan\\s*: ${what}$`) }).click();
    await expect(lead.getByTestId("from-request")).toContainText("Quinn Ellis");
    await expect(lead.getByLabel("What is it?")).toHaveValue(what);
    await lead.waitForLoadState("networkidle");
  };
  const addIt = async () => {
    await lead.locator("input[name=level]").nth(3).check();
    await lead.getByRole("button", { name: "Add it" }).click();
    await expect(lead).toHaveURL(/added=1/);
    await expect(lead.getByText("Asked for by Quinn Ellis")).toBeVisible();
  };
  await putOnPlan("Winter Coat Swap");
  await expect(lead.getByLabel("Date", { exact: true })).toHaveValue(addDays(today, 70));
  await expect(lead.getByLabel("Who is it for? (optional)")).toHaveValue("Families");
  await expect(lead.getByLabel(/^Notes/)).toHaveValue("Drop-off in the lobby.");
  await a11y(lead);
  await lead.evaluate(() => window.scrollTo(0, 0));
  await shot(lead, "add-phone");
  await lead.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot(lead, "add-phone-more");
  await leadDesk.goto(lead.url());
  await expect(leadDesk.getByTestId("from-request")).toBeVisible();
  await shot(leadDesk, "add-desktop");
  await addIt();

  await putOnPlan("Parents Night Out");
  await addIt();
  // Then deleted: the request says so.
  await lead.getByRole("link", { name: "Edit" }).click();
  await lead.waitForLoadState("networkidle");
  await lead.getByRole("button", { name: "Delete" }).click();
  await lead.getByRole("button", { name: "Delete" }).click();
  await expect(lead).toHaveURL(/\/communications$/);

  // Not this time, with a reason.
  await lead.waitForLoadState("networkidle");
  const coffee = lead.getByTestId("waiting-request").filter({ hasText: "New coffee team" });
  await coffee.getByRole("button", { name: /^Not this time/ }).click();
  await expect(coffee).toContainText("Quinn Ellis will see this.");
  await coffee.getByRole("button", { name: "Say not this time" }).click();
  await expect(coffee.getByRole("alert")).toContainText("Give a reason");
  await coffee.getByLabel(/Why not this time/).fill("The team is full until spring. Ask again in April.");
  await coffee.getByRole("button", { name: "Say not this time" }).click();
  await expect(lead.getByTestId("waiting-request")).toHaveCount(1);

  // The asker: news on Home, then each state in My requests.
  for (const [page, size] of [
    [desk, "desktop"],
    [phone, "phone"],
  ] as const) {
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByTestId("home-communications")).toHaveCount(3);
    await expect(page.getByTestId("home-communications").filter({ hasText: "On the plan: Winter Coat Swap" })).toBeVisible();
    await a11y(page);
    await shot(page, `home-answers-${size}`);
  }
  await phone.getByRole("link", { name: /See\s*the answer about Winter Coat Swap/ }).click();
  const mine = (page: Page, what: string) => page.getByTestId("my-request").filter({ hasText: what });
  await expect(mine(phone, "Winter Coat Swap")).toContainText("On the plan");
  await expect(mine(phone, "Parents Night Out")).toContainText("It was on the plan and has since been removed.");
  await expect(mine(phone, "New coffee team")).toContainText("The team is full until spring.");
  await expect(mine(phone, "Neighbors Picnic").getByRole("link", { name: /^Change/ })).toBeVisible();
  await expect(phone.getByText("New", { exact: true })).toHaveCount(3);
  for (const [page, size] of [
    [phone, "phone"],
    [desk, "desktop"],
  ] as const) {
    if (size === "desktop") await page.goto("/communications/requests");
    expect(await noHorizontalScroll(page)).toBe(true);
    await a11y(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `mine-${size}`);
    // The laptop shows them all at once.
    if (size === "phone") {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await shot(page, `mine-${size}-more`);
    }
  }
  // Seen now, so Home is quiet.
  await phone.goto("/");
  await expect(phone.getByTestId("home-communications")).toHaveCount(0);

  // Change one and take it back.
  await phone.goto("/communications/requests", { waitUntil: "networkidle" });
  await mine(phone, "Neighbors Picnic").getByRole("link", { name: /^Change/ }).click();
  await phone.waitForLoadState("networkidle");
  await phone.getByLabel("What is it?").fill("Neighbors Cookout");
  await phone.getByRole("button", { name: "Save changes" }).click();
  await expect(phone).toHaveURL(/saved=1/);
  await phone.waitForLoadState("networkidle");
  await mine(phone, "Neighbors Cookout").getByRole("button", { name: /^Take back/ }).click();
  await mine(phone, "Neighbors Cookout").getByRole("button", { name: "Yes, take back" }).click();
  await expect(mine(phone, "Neighbors Cookout")).toHaveCount(0);

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
