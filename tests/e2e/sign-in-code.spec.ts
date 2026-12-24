import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

/** Story 19.21: signing in with the emailed code. Everyone here is made up. Set SHOTS to a folder to keep the pictures. */

const SHOTS = process.env.SHOTS;
const EMAIL = "jordan.code.e2e@example.org";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 };
const LAPTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 };
const WRONG = "That code isn’t right. Check the newest email.";

type Mail = { to: string; subject: string; text: string; html: string };
const emails = async (to = EMAIL) =>
  (await readFile(E2E_EMAIL_FILE, "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Mail).filter((m) => m.to === to);
const other = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

/** Asks on the page and gives back the newest email, if one was sent. */
async function ask(page: Page, email = EMAIL, path = "/sign-in") {
  const before = (await emails(email)).length;
  await page.goto(path);
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "We emailed you a code" })).toBeVisible();
  const sent = await emails(email);
  return sent.length > before ? sent.at(-1)! : null;
}
const codeOf = (mail: Mail | null) => mail!.subject.slice(0, 6);
const field = (page: Page) => page.getByLabel("6-digit code");
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 85, animations: "disabled" });
};

test.beforeAll(async () => {
  const pool = new Pool({ connectionString: E2E_DATABASE_URL });
  await pool.query(`INSERT INTO "user" (id, name, email, email_verified, app_role, active) VALUES ($1, 'Jordan Ellis', $2, false, 'staff', true) ON CONFLICT (email) DO NOTHING`, [uuidv7(), EMAIL]);
  await pool.end();
});

for (const [device, options] of [["phone", PHONE], ["laptop", LAPTOP]] as const) {
  test(`a code signs in on a ${device}`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const mail = await ask(page);
    const code = codeOf(mail);
    // One field, ready to type in, with the number keys and the phone's own offer to fill it in.
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveAttribute("inputmode", "numeric");
    await expect(field(page)).toHaveAttribute("autocomplete", "one-time-code");
    await expect(page.getByRole("status")).toContainText("The email starts with a 6-digit code");
    expect(await noSideScroll(page)).toBe(true);
    await expectNoSeriousA11yIssues(page);
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme });
      await shot(page, `code-${device}-${colorScheme}`);
    }

    // Opened again after reading the email: the app may have been reloaded.
    await page.goto("/");
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: "We emailed you a code" })).toBeVisible();
    await expect(page.getByText(`Asked for ${EMAIL}`)).toBeVisible();

    // A wrong one, by keyboard. The sixth digit sends it; the field is cleared for the next.
    await field(page).pressSequentially(other(code));
    await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible();
    await expect(field(page)).toHaveValue("");
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveAccessibleDescription(WRONG);
    await expectNoSeriousA11yIssues(page);
    await shot(page, `code-wrong-${device}`);

    // Pasted with a space, it signs in by itself.
    await field(page).evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      if (el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))) document.execCommand("insertText", false, text);
    }, `${code.slice(0, 3)} ${code.slice(3)}`);
    await expect(page).toHaveURL(`${E2E_BASE_URL}/`);
    await expect(page.getByTestId("today-greeting")).toBeVisible();
    expect((await context.cookies()).map((c) => c.name)).not.toContain("sign_in_request");
    await context.close();
  });
}

test("the email shows the code first, then the link", async ({ browser }) => {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  const mail = (await ask(page))!;
  expect(mail.subject).toBe(`${codeOf(mail)} is your staff portal code`);
  await page.setContent(mail.html.replace("<head>", '<head><meta name="viewport" content="width=device-width">'));
  await expect(page.getByText(codeOf(mail), { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /magic-link\/verify\?token=/);
  await shot(page, "email-phone");
  await context.close();
});

test("an unknown address gets the same page and words; a new one and a different email", async ({ page }) => {
  expect(await ask(page, "nobody.code.e2e@example.org")).toBeNull();
  const unknown = await page.locator("main").innerText();
  await field(page).fill("123456");
  await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible();

  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByLabel("Church email address")).toBeVisible();
  const first = codeOf(await ask(page));
  expect((await page.locator("main").innerText()).replace(EMAIL, "nobody.code.e2e@example.org")).toBe(unknown);

  const before = (await emails()).length;
  await page.getByRole("button", { name: "Send a new one" }).click();
  await expect(page.getByRole("status")).toContainText("Only the newest code works.");
  const sent = await emails();
  expect(sent).toHaveLength(before + 1);
  if (first !== codeOf(sent.at(-1)!)) {
    await field(page).fill(first);
    await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible();
  }
  await field(page).fill(codeOf(sent.at(-1)!));
  await expect(page.getByTestId("today-greeting")).toBeVisible();
});

test("five wrong tries end the code, and it says to send a new one", async ({ page }) => {
  const code = codeOf(await ask(page));
  for (let i = 1; i < 5; i++) {
    const answered = page.waitForResponse((r) => r.request().method() === "POST");
    await field(page).fill(other(code));
    await answered;
    await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible();
    await expect(field(page)).toHaveValue("");
  }
  await field(page).fill(other(code));
  await expect(page.getByRole("alert").filter({ hasText: "That code has stopped working. Send a new one." })).toBeVisible();
  await field(page).fill(code);
  await expect(field(page)).toHaveValue("");
  await expect(page.getByRole("alert").filter({ hasText: "That code has stopped working. Send a new one." })).toBeVisible();
});

test("the page an emailed interview link was for is opened after the code, once", async ({ page }) => {
  let opened = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/interviews/confirm/")) opened += 1;
  });
  const mail = await ask(page, EMAIL, `/sign-in?next=${encodeURIComponent("/interviews/confirm/made-up")}`);
  await field(page).fill(codeOf(mail));
  await expect(page).not.toHaveURL(/sign-in/);
  await page.waitForLoadState("networkidle");
  expect(opened).toBe(1);
});
