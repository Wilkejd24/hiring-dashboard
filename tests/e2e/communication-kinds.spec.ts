import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL } from "../../playwright.config";
import { a11y, addKind, kindPart, noHorizontalScroll, pickKind, settled, signedIn } from "./request-pages";

/**
 * Story 22.16: a request starts with its kind. The calendar template, Soup Supper with a sign-up added, printing with a
 * count missing, and what whoever handles requests sees, at phone and computer widths. Made-up people.
 * Set SHOTS to a folder to keep the pictures.
 */

const LEAD = "blair.kinds.e2e@example.org";
const STAFF = "devon.kinds.e2e@example.org";
const SHOTS = process.env.SHOTS;

/** The whole page in one tall window, so the menu stays at its foot. */
async function shot(page: Page, name: string, colorScheme: "light" | "dark" = "light") {
  if (!SHOTS) return;
  await settled(page);
  await page.emulateMedia({ colorScheme });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const before = page.viewportSize()!;
  const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 120);
  await page.setViewportSize({ width: before.width, height: Math.ceil(height) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 72, animations: "disabled" });
  await page.setViewportSize(before);
  await page.emulateMedia({ colorScheme: "light" });
}

/** Nothing off the side down to 320, and no serious accessibility trouble in light or dark. */
async function sound(page: Page) {
  const before = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: before.height });
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.setViewportSize(before);
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    await a11y(page);
  }
}

const clear = async (pool: Pool) => {
  for (const table of ["communication_attachment", "communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
};
const radio = (page: Page, group: RegExp, name: string) => page.getByRole("group", { name: group }).getByRole("radio", { name, exact: true }).check();
const box = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true }).check();
const open = async (page: Page, kind: string) => {
  await page.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await pickKind(page, kind);
};
/** Story 19.29 with 22.16: the kind alone is nothing to lose; an answer or a second kind is. */
async function asksOnlyForWork(page: Page) {
  const asked: string[] = [];
  let leave = false;
  page.on("dialog", (d) => {
    // The browser's own question on reloading is answered, not counted.
    if (d.type() !== "beforeunload") asked.push(d.message());
    void (leave ? d.accept() : d.dismiss());
  });
  const fromList = async () => {
    await page.goto("/communications/requests", { waitUntil: "networkidle" });
    await page.locator('a[href="/communications/requests/new"]:visible').first().click();
    await page.waitForLoadState("networkidle");
  };
  const back = () => page.evaluate(() => history.back());
  const left = () => expect(page).toHaveURL(/\/communications\/requests$/);

  await fromList();
  await pickKind(page, "tell");
  await page.getByTestId("kind-bar").getByRole("button", { name: "Change" }).click();
  await pickKind(page, "design");
  await back();
  await left();
  expect(asked).toEqual([]);

  for (const work of [
    () => page.getByRole("radio", { name: "Not sure yet" }).check(),
    () => addKind(page, "signup"),
  ]) {
    leave = true;
    await fromList();
    leave = false;
    await pickKind(page, "tell");
    await work();
    const before = asked.length;
    await back();
    await expect.poll(() => asked.length).toBe(before + 1);
    await expect(page).toHaveURL(/requests\/new$/);
  }
  expect(new Set(asked)).toEqual(new Set(["Discard this unsaved request?"]));
}

const send = async (page: Page) => {
  await page.getByRole("button", { name: /^(Send|Add) request$/ }).click();
};

test("a request starts with its kind", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await clear(pool);
  for (const [email, name, access] of [
    [LEAD, "Blair Moss", true],
    [STAFF, "Devon Reyes", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, $4, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }
  const today = churchDate(new Date());
  const desk = await signedIn(browser, LEAD, false);
  const phone = await signedIn(browser, STAFF, true);

  // The table, on both.
  await desk.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await sound(desk);
  await shot(desk, "built-kinds");
  await shot(desk, "built-kinds-dark", "dark");
  await phone.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await sound(phone);

  const scratch = await signedIn(browser, STAFF, false);
  await asksOnlyForWork(scratch);
  await scratch.context().close();

  // The calendar template. Change brings the table back and keeps what was typed.
  await pickKind(desk, "design");
  await desk.getByLabel("What is it for?").fill("Monthly printed calendar");
  await desk.getByLabel("Who is it for?").fill("Everyone on Sunday");
  await box(desk, "Calendar or schedule");
  await radio(desk, /new, a change or a template/, "A template we fill in ourselves");
  await radio(desk, /Where will you fill it in/, "Canva");
  await desk.getByLabel(/Who will fill it in/).fill("Office");
  await radio(desk, /What size/, "Letter page");
  await radio(desk, /One side or both/, "Both sides");
  await desk.getByLabel(/What changes each time/).fill("The month, the dates and the events change. Our name and address stay.");
  await desk.getByLabel(/Tell us about it/).fill("People take it home on Sunday and put it on the fridge.");
  await box(desk, "Warm");
  await desk.getByLabel(/When do you need it/).fill(addDays(today, 25));
  await radio(desk, /want us to print it/, "Yes");
  await desk.getByLabel(/How many/).fill("150");
  await radio(desk, /What paper/, "Thick paper (cardstock)");
  await desk.getByTestId("kind-bar").getByRole("button", { name: "Change" }).click();
  await pickKind(desk, "design");
  await expect(desk.getByLabel("What is it for?")).toHaveValue("Monthly printed calendar");
  await expect(desk.getByLabel(/How many/)).toHaveValue("150");
  await sound(desk);
  await shot(desk, "built-calendar");
  await send(desk);
  await expect(desk).toHaveURL(/\/communications\/requests\/[0-9a-f-]{36}$/, { timeout: 20_000 });

  // Soup Supper, with a sign-up added and taken off and added again.
  await open(phone, "tell");
  await phone.getByLabel("What is it for?").fill("Soup Supper");
  await phone.getByLabel("Who is it for?").fill("Neighbors and new families");
  await phone.getByLabel(/^Date/).fill(addDays(today, 52));
  await phone.getByLabel("What time?").fill("5:00 PM");
  await phone.getByLabel("Where is it?").fill("Fellowship hall");
  await phone.getByLabel(/Why would someone want to come/).fill("A warm meal, and an easy way to meet people.");
  await phone.getByLabel(/the one thing they should do/).fill("Sign up to bring a soup");
  await box(phone, "Friday email");
  await box(phone, "Slides");
  await addKind(phone, "signup");
  await expect(kindPart(phone, "signup").getByLabel(/When does it close/)).toBeFocused();
  await kindPart(phone, "signup").getByRole("button", { name: /Take it off/ }).click();
  await expect(kindPart(phone, "signup")).toHaveCount(0);
  await addKind(phone, "signup");
  await phone.getByLabel(/What should we ask them/).fill("Name, and which soup they are bringing");
  await sound(phone);
  await shot(phone, "built-phone");
  await send(phone);
  await expect(phone).toHaveURL(/requests\?sent=1/, { timeout: 20_000 });

  // Printing, sent without its count: it goes to the first thing to put right.
  await open(phone, "print");
  await phone.getByLabel("What is it for?").fill("Table tents for the supper");
  await expect(phone.getByLabel("Who is it for?")).toHaveCount(0);
  await box(phone, "Communications already has the file");
  await radio(phone, /What do you want printed/, "Something else");
  await phone.getByLabel(/What is it\?/).fill("Table tents");
  await radio(phone, /What size/, "Postcard, 4 by 6");
  await phone.getByLabel(/When do you need it/).fill(addDays(today, 20));
  await send(phone);
  await expect(phone.getByText("Say how many, as a number.")).toBeInViewport();
  await sound(phone);
  await shot(phone, "built-printing");
  await phone.getByLabel(/How many/).fill("40");
  await send(phone);
  await expect(phone).toHaveURL(/requests\?sent=1/, { timeout: 20_000 });

  // What whoever handles requests sees, and says yes to.
  await desk.goto("/communications/requests", { waitUntil: "networkidle" });
  await desk.getByTestId("waiting-request").filter({ hasText: "Soup Supper" }).filter({ hasText: "Sign-up" }).getByRole("link", { name: /^Answer/ }).click();
  await expect(desk.getByTestId("would-like")).toHaveText("Devon would like: Friday email, Slides.");
  await desk.waitForLoadState("networkidle");
  await desk.getByRole("radio", { name: /^3 ·/ }).check();
  await expect(desk.getByTestId("answer-job-signup")).toBeVisible();
  await sound(desk);
  await shot(desk, "built-answer");
  await desk.getByRole("button", { name: "Say yes" }).click();
  await expect(desk.getByTestId("being-made")).toContainText("Sign-up", { timeout: 20_000 });

  // Leave the module closed for the specs that follow.
  await clear(pool);
  await pool.end();
});
