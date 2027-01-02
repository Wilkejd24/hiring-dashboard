import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { addDays } from "../../data/communications/days";
import { churchDate } from "../../data/core/church-date";
import { E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/**
 * Story 22.13: someone asks on a phone with a picture, a file and a link; the lead reads both lists on a laptop,
 * adds one more and takes everything down with Download all. Made-up people and events. Set SHOTS to a folder to keep the pictures.
 */

import { addKind, pickKind } from "./request-pages";
const LEAD = "dana.attach.e2e@example.org";
const ASKER = "sam.attach.e2e@example.org";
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
  await page.getByRole("button", { name: "Email me a code" }).click();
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
const mode = async (page: Page, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
};
const a11y = async (page: Page) => {
  await settled(page);
  await expectNoSeriousA11yIssues(page);
  await mode(page, "dark");
  await expectNoSeriousA11yIssues(page);
  await mode(page, "light");
};
const fitsAt320 = async (page: Page) => {
  const before = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize(before);
};
/** The whole page as one tall picture, light and dark. */
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await settled(page);
  const before = page.viewportSize()!;
  const height = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main, form, body")].map((e) => e.getBoundingClientRect().height)) + 160);
  await page.setViewportSize({ width: before.width, height: Math.ceil(height) });
  await page.screenshot({ path: `${SHOTS}/built-attachments-${name}.jpg`, type: "jpeg", quality: 75, animations: "disabled" });
  await mode(page, "dark");
  await page.screenshot({ path: `${SHOTS}/built-attachments-${name}-dark.jpg`, type: "jpeg", quality: 75, animations: "disabled" });
  await mode(page, "light");
  await page.setViewportSize(before);
};

/** A made-up poster, drawn in the browser. */
async function poster(page: Page, background: string): Promise<Buffer> {
  const url = await page.evaluate((color) => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const g = canvas.getContext("2d")!;
    g.fillStyle = color;
    g.fillRect(0, 0, 900, 1200);
    g.fillStyle = "#fff6e5";
    g.beginPath();
    g.arc(450, 430, 240, 0, Math.PI * 2);
    g.fill();
    g.font = "bold 90px sans-serif";
    g.textAlign = "center";
    g.fillText("SUPPER", 450, 900);
    return canvas.toDataURL("image/png");
  }, background);
  return Buffer.from(url.split(",")[1]!, "base64");
}
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

async function askForDesign(page: Page) {
  // A design alone has no spot for other files; a sign-up with it brings the one at the end.
  await addKind(page, "signup");
  await page.getByRole("radio", { name: "Not an event" }).check();
  await page.getByRole("checkbox", { name: "Slides", exact: true }).check();
  await page.getByRole("checkbox", { name: "Flyer, poster or card", exact: true }).check();
  await page.getByLabel(/Tell us about it/).fill("Neighbors. Come hungry.");
  await page.getByRole("checkbox", { name: "Warm", exact: true }).check();
  await page.getByLabel(/What exact words must be on it/).fill("Harvest Supper.");
  await page.getByRole("radio", { name: "Yes", exact: true }).first().check();
  await page.getByRole("radio", { name: "Letter page" }).check();
}

test("pictures, files and links travel with a request", async ({ browser }) => {
  test.setTimeout(240_000);
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  for (const table of ["communication_attachment", "communication_request", "communication_design", "communication_item", "communication_settings"]) await pool.query(`DELETE FROM ${table}`);
  for (const [email, name, access] of [
    [LEAD, "Dana Ortiz", true],
    [ASKER, "Sam Whitlow", false],
  ] as const) {
    await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active, communications_access, communications_level) VALUES ($1, $2, $3, true, 'staff', true, $4, CASE WHEN $4 THEN 'manage' ELSE 'view' END) ON CONFLICT (email) DO NOTHING`, [uuidv7(), name, email, access]);
  }

  const phone = await signedIn(browser, ASKER, true);
  const desk = await signedIn(browser, LEAD, false);

  await phone.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await pickKind(phone, "design");
  await phone.getByLabel("What is it for?").fill("Harvest Supper");
  await phone.getByLabel("Who is it for?").fill("Families on our street");
  await askForDesign(phone);
  await phone.getByLabel(/When do you need it/).fill(addDays(churchDate(new Date()), 40));
  const inspiration = phone.getByTestId("spot-inspiration");
  const extra = phone.getByTestId("spot-extra");

  await phone.getByTestId("pick-inspiration").setInputFiles({ name: "supper-table.png", mimeType: "image/png", buffer: await poster(phone, "#9a4a2b") });
  await expect(inspiration.getByLabel(/What do you like about it\?/)).toHaveCount(1);
  await inspiration.getByLabel(/What do you like about it\?/).fill("The colors, and how warm it feels");
  await inspiration.getByRole("button", { name: "Paste a link" }).click();
  await inspiration.getByLabel("The link").fill("not a link");
  await inspiration.getByRole("button", { name: "Add link" }).click();
  await expect(inspiration.getByRole("alert")).toHaveText("Paste the whole link, starting with https://");
  await inspiration.getByLabel("The link").fill("example.org/harvest-night");
  await inspiration.getByLabel("The link").press("Enter");
  await expect(inspiration.getByTestId("draft")).toHaveCount(2);
  await inspiration.getByLabel(/What do you like about it\?/).last().fill("The hand lettering");

  // A kind we can't use says so on itself; a dropped connection offers to try again.
  await phone.getByTestId("pick-extra").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Just some notes.") });
  await expect(extra.getByRole("alert")).toContainText("We can't use this kind of file");
  await extra.getByRole("button", { name: "Remove notes.txt" }).click();
  await phone.route("**/communications/requests/upload", (route) => route.abort(), { times: 1 });
  await phone.getByTestId("pick-extra").setInputFiles({ name: "table-layout.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(extra.getByRole("alert")).toContainText("It didn’t go up");
  await extra.getByRole("button", { name: /Try again/ }).click();
  await extra.getByLabel(/What is it for\?/).fill("Use this layout for the tables");

  await fitsAt320(phone);
  await a11y(phone);
  await shot(phone, "form-phone");

  await phone.getByRole("button", { name: "Send request" }).click();
  await expect(phone).toHaveURL(/\/communications\/requests\?sent=1$/, { timeout: 20_000 });
  await phone.getByRole("link", { name: /Harvest Supper/ }).first().click();
  await expect(phone).toHaveURL(/\/communications\/requests\/[0-9a-f-]{36}$/);
  const path = new URL(phone.url()).pathname;
  await expect(phone.getByTestId("list-inspiration").getByTestId("attachment")).toHaveCount(2);
  await expect(phone.getByTestId("list-extra").getByTestId("attachment")).toHaveCount(1);
  await expect(phone.getByRole("link", { name: "Download table-layout.pdf" })).toBeVisible();
  // What a browser is told about a served file: what it is, never to guess, keep no copy, and run nothing in it.
  const served = await phone.request.get((await phone.getByRole("link", { name: "Download supper-table.png" }).getAttribute("href"))!);
  expect(served.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(served.headers()["content-security-policy"]).toContain("sandbox");
  await fitsAt320(phone);
  await a11y(phone);
  await shot(phone, "request-phone");

  // The lead reads it on a laptop, adds a link, then takes it out again.
  await desk.goto(path, { waitUntil: "networkidle" });
  const list = desk.getByTestId("list-extra");
  await list.getByRole("button", { name: "Add an attachment" }).click();
  await list.getByRole("button", { name: "Paste a link" }).click();
  await list.getByLabel("The link").fill("example.org/room-plan");
  await list.getByRole("button", { name: "Add", exact: true }).click();
  await expect(list.getByTestId("attachment")).toHaveCount(2);
  await list.getByRole("button", { name: /Remove example\.org\/room-plan/ }).click();
  await list.getByRole("button", { name: "Keep" }).click();
  await expect(list.getByTestId("attachment")).toHaveCount(2);
  await list.getByRole("button", { name: /Remove example\.org\/room-plan/ }).click();
  await list.getByRole("button", { name: "Yes, remove" }).click();
  await expect(list.getByTestId("attachment")).toHaveCount(1);
  await a11y(desk);
  await shot(desk, "request-laptop");

  // With the design job made, the card offers the files for the design team's form.
  const requestId = path.split("/").pop();
  const leadId = (await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [LEAD])).rows[0]!.id;
  await pool.query(`UPDATE communication_request SET state = 'accepted', handled_by = $2 WHERE id = $1`, [requestId, leadId]);
  await pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id) VALUES ($1, $2, 'design', $3)`, [uuidv7(), requestId, leadId]);
  await desk.reload({ waitUntil: "networkidle" });
  const files = desk.getByTestId("design-files");
  await expect(files).toContainText("2 to add to their form");
  const [download] = await Promise.all([desk.waitForEvent("download"), files.getByRole("link", { name: "Download all" }).click()]);
  expect(download.suggestedFilename()).toBe("Harvest Supper files.zip");
  await a11y(desk);
  await shot(desk, "design-laptop");

  await desk.goto("/communications/requests/new", { waitUntil: "networkidle" });
  await pickKind(desk, "design");
  await desk.getByLabel("What is it for?").fill("Spring Picnic");
  await askForDesign(desk);
  await desk.getByTestId("pick-inspiration").setInputFiles({ name: "last-year.png", mimeType: "image/png", buffer: await poster(desk, "#2f5d50") });
  await desk.getByTestId("spot-inspiration").getByLabel(/What do you like about it\?/).fill("The colors");
  await desk.getByTestId("pick-extra").setInputFiles({ name: "schedule.pdf", mimeType: "application/pdf", buffer: pdf });
  await desk.getByTestId("spot-extra").getByLabel(/What is it for\?/).fill("The times for each part");
  await shot(desk, "form-laptop");

  await pool.end();
});
