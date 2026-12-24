import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../src/communications/days";
import { churchDate } from "../../src/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Stories 22.3, 22.5 and 22.6: staff ask for things on the one form, the lead says yes to one with where it goes and
 * who makes what, asks about another and says not this time to a third; the asker and the maker each see their part. Made-up people and events. Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "harper.requests.e2e@example.org";
const STAFF = "quinn.requests.e2e@example.org";
const MAKER = "rowan.requests.e2e@example.org";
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

/** The bar at 320 px: every label on one line and nothing off the side. */
async function tabsFit(page: Page) {
  await page.setViewportSize({ width: 320, height: 640 });
  const bar = page.getByRole("navigation", { name: "Sections" });
  await expect(bar.getByRole("link", { name: "Requests" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "To do" })).toHaveCount(0);
  const fits = await bar.locator("ul").evaluate((ul) => {
    const oneLine = [...ul.querySelectorAll("a")].every((a) => {
      const words = document.createRange();
      words.selectNodeContents(a.lastChild!);
      return words.getClientRects().length === 1;
    });
    const result = { tabs: ul.children.length, oneLine, inside: ul.scrollWidth <= ul.clientWidth };
    return result;
  });
  expect(fits).toEqual({ tabs: 4, oneLine: true, inside: true });
  expect(await noHorizontalScroll(page)).toBe(true);
  await shot(page, "bar-320");
  await page.setViewportSize({ width: 390, height: 844 });
}

test("staff ask on a phone, the lead answers, the askers see it", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, role, access] of [
    [LEAD, "Harper Lane", "admin", false],
    [STAFF, "Quinn Ellis", "staff", false],
    [MAKER, "Rowan Pike", "staff", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, onboarding_level, communications_level) VALUES ($1, $2, $3, true, $4, true, $5, CASE $4::app_role WHEN 'staff' THEN 'off' WHEN 'interviewer' THEN 'view' ELSE 'manage' END, CASE WHEN $5 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, role, access]);
  }
  const today = churchDate(new Date());

  const phone = await signedIn(browser, STAFF, true);
  /** The whole page at once, in a window tall enough for it. */
  const whole = async (page: Page, name: string, width: number) => {
    if (!SHOTS) return;
    const before = page.viewportSize()!;
    await page.setViewportSize({ width, height: 900 });
    const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 260);
    await page.setViewportSize({ width, height: Math.ceil(height) });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/built-requests-${name}.jpg`, type: "jpeg", quality: 80, animations: "disabled" });
    await page.setViewportSize(before);
  };
  const pick = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true }).check();
  const start = async (page: Page, what: string, who: string) => {
    await page.goto("/communications/requests/new", { waitUntil: "networkidle" });
    await page.getByLabel("What is it for?").fill(what);
    await page.getByLabel("Who is it for?").fill(who);
  };
  const send = async (what: string) => {
    await phone.getByRole("button", { name: "Send request" }).click();
    await expect(phone).toHaveURL(/requests\?sent=1/);
    await expect(phone.getByTestId("my-request").filter({ hasText: what })).toContainText("Sent");
  };

  // From the module: the one form, with everything picked.
  await phone.goto("/communications", { waitUntil: "networkidle" });
  await phone.getByRole("link", { name: "New request" }).click();
  await expect(phone.getByRole("heading", { name: "New request" })).toBeVisible();
  await phone.waitForLoadState("networkidle");
  // Left empty, it says what is missing.
  await phone.getByRole("button", { name: "Send request" }).click();
  await expect(phone.getByText("Pick at least one.")).toBeVisible();
  await phone.getByLabel("What is it for?").fill("Winter Coat Swap");
  await expect(phone.getByText("Say what it is, in up to")).toHaveCount(0);
  await phone.getByLabel("Who is it for?").fill("Families on our street");
  await phone.getByLabel(/^Date/).fill(addDays(today, 70));
  await phone.getByLabel("What time?").fill("10:00 AM");
  await phone.getByLabel("Where is it?").fill("Fellowship hall");
  await expect(phone.getByTestId("need-design")).toHaveCount(0);
  for (const need of ["Tell people about it", "Design something", "Let people sign up"]) await pick(phone, need);
  await phone.getByLabel(/Why would someone want to come/).fill("A warm coat that fits, for free.");
  await phone.getByLabel(/the one thing they should do/).fill("Sign up for a time");
  await phone.getByLabel(/What does it cost/).fill("Free");
  await phone.getByRole("radio", { name: "One event or one piece" }).check();
  await phone.getByLabel(/What do you need made/).fill("A slide, a flyer and a picture for social.");
  await pick(phone, "Slides");
  await pick(phone, "Something printed");
  await phone.getByLabel(/what do you want them to feel or do/).fill("Neighbors who are new here. Feel welcome, and come.");
  for (const word of ["Warm", "Playful", "Simple"]) await pick(phone, word);
  await expect(phone.getByRole("checkbox", { name: "Bold" })).toBeDisabled();
  await phone.getByLabel(/What exact words must be on it/).fill("Winter Coat Swap. 10:00 AM. Fellowship hall.");
  await phone.getByLabel(/What should we ask them/).fill("Name and coat sizes");
  await expect(phone.getByTestId("need-design").getByTestId("how-early")).toContainText("ready by");
  expect(await noHorizontalScroll(phone)).toBe(true);
  await a11y(phone);
  await whole(phone, "form-phone", 390);
  await whole(phone, "form-desktop", 1280);
  await send("Winter Coat Swap");

  // Not an event, and sooner than we ask for: a safer day, and it still goes.
  await start(phone, "Sign for the kids hallway", "New families");
  await phone.getByRole("radio", { name: "Not an event" }).check();
  await pick(phone, "Design something");
  await phone.getByRole("radio", { name: "One event or one piece" }).check();
  await phone.getByLabel(/What do you need made/).fill("A sign that points to check-in.");
  await pick(phone, "Something printed");
  await phone.getByLabel(/what do you want them to feel or do/).fill("Parents. Find the desk without asking.");
  await phone.getByLabel(/When do you need it/).fill(addDays(today, 5));
  await phone.getByLabel(/Why that day/).fill("New families start then");
  await expect(phone.getByTestId("how-early")).toContainText("We ask for 2 weeks");
  await expect(phone.getByTestId("how-early")).toContainText("You can still send it.");
  await phone.getByTestId("how-early").scrollIntoViewIfNeeded();
  await shot(phone, "short-notice");
  await send("Sign for the kids hallway");

  // Not sure yet when.
  await start(phone, "New coffee team", "Anyone who likes mornings");
  await phone.getByRole("radio", { name: "Not sure yet" }).check();
  await pick(phone, "Something else");
  await phone.getByLabel(/^What do you need\?/).last().fill("Help finding people for the team.");
  await send("New coffee team");

  const lead = await signedIn(browser, LEAD, true);
  await lead.goto("/communications", { waitUntil: "networkidle" });
  await tabsFit(lead);
  await lead.goto("/", { waitUntil: "networkidle" });
  await expect(lead.getByTestId("home-communications").filter({ hasText: "3 requests waiting" })).toBeVisible();
  const open = async (what: string) => {
    await lead.goto("/communications/requests", { waitUntil: "networkidle" });
    await lead.getByTestId("waiting-request").filter({ hasText: what }).getByRole("link", { name: /^(Answer|Open)/ }).click();
    await expect(lead.getByRole("heading", { level: 1, name: what })).toBeVisible();
    await lead.waitForLoadState("networkidle");
  };
  await lead.goto("/communications/requests", { waitUntil: "networkidle" });
  await expect(lead.getByTestId("waiting-request").filter({ hasText: "Sign for the kids hallway" })).toContainText("Short notice");
  await a11y(lead);
  await shot(lead, "waiting");

  // Yes: the level fills in the places, one comes off, and each thing to make gets a person.
  await open("Winter Coat Swap");
  await expect(lead.getByTestId("told")).toContainText("A warm coat that fits, for free.");
  await expect(lead.getByTestId("told")).toContainText("Warm, Playful, Simple");
  await lead.getByRole("button", { name: "Say yes" }).click();
  await expect(lead.getByText("Choose a level.")).toBeVisible();
  await lead.getByRole("radio", { name: /^4 ·/ }).check();
  const places = lead.getByTestId("answer-places");
  await expect(places).not.toContainText("Website");
  await expect(places.getByRole("checkbox", { checked: true })).not.toHaveCount(0);
  await places.getByRole("checkbox", { name: /^Social/ }).check();
  const off = places.getByRole("checkbox", { checked: true }).first();
  const removed = (await off.locator("xpath=following-sibling::span[1]").textContent())!;
  await off.uncheck();
  await lead.getByTestId("answer-job-signup").getByRole("combobox").selectOption({ label: "Rowan Pike" });
  await lead.getByLabel(/^A line to Quinn/).fill("Love this. The lobby slides and social will carry it.");
  expect(await noHorizontalScroll(lead)).toBe(true);
  await a11y(lead);
  await whole(lead, "answer-desktop", 1280);
  await lead.getByRole("button", { name: "Say yes" }).click();
  await expect(lead.getByTestId("where-it-goes")).toContainText("Social");
  await expect(lead.getByTestId("where-it-goes")).not.toContainText(removed);
  await expect(lead.getByTestId("job")).toHaveCount(2);

  // A question first.
  await open("Sign for the kids hallway");
  await lead.getByRole("button", { name: "Ask Quinn something" }).click();
  await lead.getByLabel(/What do you need to know from Quinn/).fill("Which wall does it go on?");
  await lead.getByRole("button", { name: "Send the question" }).click();
  await expect(lead.getByTestId("notes")).toContainText("Which wall");

  // Not this time, with a reason.
  await open("New coffee team");
  await lead.getByRole("button", { name: "Not this time" }).click();
  await lead.getByRole("button", { name: "Say not this time" }).click();
  await expect(lead.getByRole("alert").filter({ hasText: "Give a reason" })).toBeVisible();
  await lead.getByLabel(/Why not this time/).fill("The team is full until spring. Ask again in April.");
  await lead.getByRole("button", { name: "Say not this time" }).click();
  await expect(lead.getByTestId("the-answer")).toContainText("full until spring");

  // The person making the sign-up: it is on their Home, and done takes the link.
  const maker = await signedIn(browser, MAKER, true);
  await expect(maker.getByTestId("home-communications")).toContainText("Sign-up: Winter Coat Swap");
  await maker.getByRole("link", { name: /Sign-up for Winter Coat Swap/ }).click();
  await expect(maker.getByTestId("told")).toContainText("Name and coat sizes");
  await maker.waitForLoadState("networkidle");
  await expect(maker.getByRole("button", { name: /^It’s done/ })).toHaveCount(1);
  await maker.getByRole("button", { name: /^It’s done/ }).click();
  await maker.getByLabel("The link people sign up with").fill("https://signup.example.org/coats");
  await maker.getByRole("button", { name: "Mark it done" }).click();
  await expect(maker.getByRole("link", { name: /Open the sign-up page/ })).toBeVisible();
  await a11y(maker);

  // The asker: news on Home, where it goes, the link, and a question to answer.
  await phone.goto("/", { waitUntil: "networkidle" });
  await expect(phone.getByTestId("home-communications")).toHaveCount(3);
  await a11y(phone);
  await phone.getByRole("link", { name: /See\s*the answer about Winter Coat Swap/ }).click();
  await expect(phone.getByTestId("the-answer")).toContainText("Love this.");
  await expect(phone.getByTestId("where-it-goes")).toContainText("Social");
  await expect(phone.getByRole("link", { name: /Open the sign-up page/ })).toHaveAttribute("href", "https://signup.example.org/coats");
  await expect(phone.getByTestId("answer")).toHaveCount(0);
  await a11y(phone);
  await whole(phone, "asker-phone", 390);
  await phone.waitForLoadState("networkidle");
  await phone.getByRole("button", { name: "The date changed, or it’s off" }).click();
  await phone.getByLabel(/^What changed/).fill("It moved a week later.");
  await phone.getByRole("button", { name: "Tell communications" }).click();
  await expect(phone.getByText("Communications knows something changed")).toBeVisible();

  await phone.goto("/communications/requests", { waitUntil: "networkidle" });
  const mine = (what: string) => phone.getByTestId("my-request").filter({ hasText: what });
  await expect(mine("New coffee team")).toContainText("full until spring");
  await expect(mine("Winter Coat Swap")).toContainText("Telling people");
  await whole(phone, "mine-phone", 390);
  expect(await noHorizontalScroll(phone)).toBe(true);
  await a11y(phone);
  await mine("Sign for the kids hallway").getByRole("link", { name: /^Answer the question/ }).click();
  await phone.waitForLoadState("networkidle");
  await phone.getByLabel("Your answer").fill("The one by the stairs.");
  await phone.getByRole("button", { name: "Send it" }).click();
  await expect(phone.getByTestId("notes")).toContainText("by the stairs");

  // Both are back with the lead.
  await open("Winter Coat Swap");
  await expect(lead.getByText("says something changed")).toBeVisible();
  await lead.getByRole("button", { name: "It’s taken care of" }).click();
  await expect(lead.getByText("says something changed")).toHaveCount(0);
  await lead.goto("/communications/requests", { waitUntil: "networkidle" });
  await expect(lead.getByTestId("waiting-request")).toHaveCount(1);

  // Change one and take it back.
  await phone.goto("/communications/requests", { waitUntil: "networkidle" });
  await mine("Sign for the kids hallway").getByRole("link", { name: /^Change/ }).click();
  await phone.waitForLoadState("networkidle");
  await expect(phone.getByLabel(/What do you need made/)).toHaveValue("A sign that points to check-in.");
  await phone.getByLabel("What is it for?").fill("Two hallway signs");
  await phone.getByRole("button", { name: "Save changes" }).click();
  await expect(phone).toHaveURL(/saved=1/);
  await phone.waitForLoadState("networkidle");
  await mine("Two hallway signs").getByRole("button", { name: /^Take back/ }).click();
  await mine("Two hallway signs").getByRole("button", { name: "Yes, take back" }).click();
  await expect(mine("Two hallway signs")).toHaveCount(0);

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
