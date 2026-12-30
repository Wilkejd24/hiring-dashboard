import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";
import { expectNoSeriousA11yIssues } from "./axe";

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const REFUSED = "You do not have permission to see this page.";
const LAST_ADMIN = "There must always be at least one active admin.";
const INTERVIEWER_EMAIL = "ivan.interviewer@example.org";
const INTERVIEWER_NAME = "Ivan Interviewer";
const HELPER_EMAIL = "wren.helper@example.org";

type Captured = { to: string; text: string };

async function emailsTo(address: string): Promise<Captured[]> {
  try {
    const raw = await readFile(E2E_EMAIL_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured)
      .filter((m) => m.to === address);
  } catch {
    return [];
  }
}

async function requestLink(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
}

async function latestLinkFor(email: string, before: number): Promise<string> {
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const messages = await emailsTo(email);
  return messages.at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
}

/**
 * Signs in through the emailed link. Better Auth limits link opens to 5 a
 * minute per address; a limited open (429) never reaches the link, so wait and retry.
 */
async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await requestLink(page, email);
  const link = await latestLinkFor(email, before);
  for (let attempt = 0; attempt < 15; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
}

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("admin manages an interviewer; the interviewer is refused admin pages; the log shows it all", async ({ browser }) => {
  test.setTimeout(180_000);

  // Admin signs in and sees the admin links.
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await expect(nav(admin).getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  await expect(nav(admin).getByRole("link", { name: "Users" })).toHaveCount(0);
  await expect(nav(admin).getByRole("link", { name: "Access log" })).toHaveCount(0);

  // Adds an interviewer through the form (E01-REQ-08).
  await nav(admin).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(admin.getByRole("main").getByRole("link", { name: /^Access log/ })).toBeVisible();
  await admin.getByRole("main").getByRole("link", { name: /^People/ }).click();
  await expect(admin).toHaveURL(/\/settings\/users$/);
  await expect(admin.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
  // Story 19.22: several at once, here from a pasted list, each with their own levels.
  await admin.getByRole("link", { name: "Add people" }).click();
  await admin.getByRole("button", { name: "Paste a list" }).click();
  await admin.getByLabel("One person on each line").fill(`${INTERVIEWER_NAME}\t${INTERVIEWER_EMAIL}\nWren Helper, ${HELPER_EMAIL}`);
  await admin.getByRole("button", { name: "Use 2 people" }).click();
  const [ivanRow, wrenRow] = [admin.getByTestId("new-person").nth(0), admin.getByTestId("new-person").nth(1)];
  await expect(wrenRow.getByLabel("Email")).toHaveValue(HELPER_EMAIL);
  await ivanRow.getByLabel("Hiring").selectOption({ label: "Interviewer" });
  await ivanRow.getByLabel("Onboarding").selectOption({ label: "View" });
  await ivanRow.getByLabel("Receipts").selectOption({ label: "Off" });
  await ivanRow.getByLabel("Communications").selectOption({ label: "Off" });
  // One address already here: nobody is added, and the row says why.
  await wrenRow.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  // Story 19.24: ticked at the start, and the button says what it will do.
  const welcome = admin.getByRole("checkbox", { name: "Email them how to sign in" });
  await expect(welcome).toBeChecked();
  await welcome.uncheck();
  await expect(admin.getByRole("button", { name: "Add 2 people" })).toBeVisible();
  await welcome.check();
  await admin.getByRole("button", { name: "Add and email 2 people" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: "Nobody was added." })).toBeVisible();
  await expect(wrenRow.getByRole("alert")).toBeVisible();
  await expectNoSeriousA11yIssues(admin);
  await wrenRow.getByLabel("Email").fill(HELPER_EMAIL);
  await admin.getByRole("button", { name: "Add and email 2 people" }).click();
  await expect(admin.getByText("Added 2 people. Their welcome emails are on their way.")).toBeVisible();
  const [email] = (await emailsTo(INTERVIEWER_EMAIL)).filter((m) => m.text.includes("added you to our staff portal"));
  expect(email!.text).toContain("- Hiring: ");
  expect(email!.text).not.toContain("- Receipts: ");
  await admin.getByRole("link", { name: "See everyone" }).click();
  const row = admin.getByTestId("user-row").filter({ hasText: INTERVIEWER_EMAIL });
  await expect(row).toContainText("Interviewer");
  await admin.getByRole("searchbox", { name: "Find a person" }).fill("wren");
  await expect(admin.getByTestId("user-row")).toHaveCount(1);
  await expectNoSeriousA11yIssues(admin);

  // The access log shows user.created (the first admin's own creation is a second such row, retro A9).
  await admin.goto("/settings/access-log");
  await expect(
    admin.getByTestId("access-log-row").filter({ hasText: "user.created" }).filter({ hasText: INTERVIEWER_EMAIL }),
  ).toContainText(INTERVIEWER_NAME);

  // The interviewer signs in from the captured email and sees no admin links...
  const ivanContext = await browser.newContext();
  const ivan = await ivanContext.newPage();
  await signIn(ivan, INTERVIEWER_EMAIL);
  await expect(ivan.getByTestId("app-role")).toHaveText(INTERVIEWER_EMAIL);
  // Story 19.2: Hiring's pages show under it once one of them is open.
  await nav(ivan).getByRole("link", { name: "Hiring" }).click();
  await expect(nav(ivan).getByRole("link", { name: "Roles" })).toBeVisible();
  // E07-REQ-104: no Settings item for an interviewer.
  await expect(nav(ivan).getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(nav(ivan).getByRole("link", { name: "Users" })).toHaveCount(0);
  await expect(nav(ivan).getByRole("link", { name: "Access log" })).toHaveCount(0);

  // ...and is refused both admin pages (E01-REQ-11/12).
  for (const path of ["/settings/users", "/settings/access-log"]) {
    await ivan.goto(path);
    await expect(ivan.getByText(REFUSED)).toBeVisible();
    await expect(ivan.getByTestId("user-row")).toHaveCount(0);
    await expect(ivan.getByTestId("access-log-row")).toHaveCount(0);
  }

  // Admin filters the log by the interviewer: only their events, newest first, both refusals included.
  await admin.goto("/settings/access-log");
  await admin.getByLabel("Done by").selectOption({ label: `${INTERVIEWER_NAME} (${INTERVIEWER_EMAIL})` });
  await admin.getByRole("button", { name: "Filter" }).click();
  await expect(admin).toHaveURL(/user=/);
  const rows = admin.getByTestId("access-log-row");
  // Sign-in lands on Home, then Hiring opens Today: the Today read once each.
  await expect(rows).toHaveCount(5);
  const logged = await rows.getByTestId("access-log-action").allTextContents();
  expect(logged.slice(0, 2)).toEqual(["access_log.viewed", "user.listed"]);
  expect(logged.at(-1)).toBe("sign_in.succeeded");
  expect(logged.slice(2, -1).sort()).toEqual(["today.listed", "today.listed"]);
  await expect(rows.getByTestId("access-log-outcome")).toHaveText(["Refused", "Refused", ...Array<string>(3).fill("Allowed")]);
  for (const r of await rows.all()) await expect(r).toContainText(INTERVIEWER_NAME);
  const times = await rows.locator("time").evaluateAll((els) => els.map((e) => Date.parse(e.getAttribute("datetime")!)));
  expect([...times].sort((a, b) => b - a)).toEqual(times);

  // Story 19.22: the admin changes what they can use; it works at once for someone signed in. Then deactivates them (E01-REQ-09).
  await admin.goto("/settings/users");
  await admin.getByRole("link", { name: INTERVIEWER_NAME }).click();
  await expect(admin.getByRole("heading", { name: INTERVIEWER_NAME, level: 1 })).toBeVisible();
  const level = (module: string, name: string) => admin.getByTestId(`level-${module}`).getByRole("radio", { name, exact: true });
  const save = async () => {
    await admin.getByRole("button", { name: "Save changes" }).click();
    await expect(admin.getByTestId("saved-message")).toBeVisible();
    await expect(admin.getByTestId("saved-message")).toHaveCount(0, { timeout: 15_000 });
  };
  // Their page says when it went; a second press within a minute is held.
  const welcomeRow = admin.getByTestId("welcome-row");
  await expect(welcomeRow).toContainText("Sent ");
  await welcomeRow.getByRole("button", { name: "Send again" }).click();
  await expect(welcomeRow.getByRole("status")).toContainText(/less than a minute ago|on its way/);
  await expect(level("hiring", "Interviewer")).toBeChecked();
  await level("hiring", "Hiring manager").check();
  await save();
  await admin.reload();
  await expect(level("hiring", "Hiring manager")).toBeChecked();
  await expectNoSeriousA11yIssues(admin);
  // Off asks first, and Cancel leaves it as it was.
  await level("hiring", "Off").check();
  await admin.getByRole("button", { name: "Save changes" }).click();
  const asks = admin.getByTestId("turn-off");
  await expect(asks).toContainText("Turn off Hiring for Ivan?");
  // The dialog fades in; its colors are read once it has.
  await admin.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  await expectNoSeriousA11yIssues(admin);
  await asks.getByRole("button", { name: "Cancel" }).click();
  await ivan.goto("/roles");
  await expect(ivan.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  await admin.getByRole("button", { name: "Save changes" }).click();
  await asks.getByRole("button", { name: "Turn off Hiring" }).click();
  await expect(admin.getByTestId("saved-message")).toBeVisible();
  await ivan.goto("/roles");
  await expect(ivan.getByText(REFUSED)).toBeVisible();
  await expect(nav(ivan).getByRole("link", { name: "Hiring" })).toHaveCount(0);
  // Story 26.1: one press, no question first, and the message takes it back.
  const access = admin.getByTestId("portal-access");
  await access.getByRole("button", { name: "Turn off now" }).click();
  await expect(access).toContainText("Portal access is off");
  await expect(access).toContainText(/Since today, .+, by Admin/);
  await admin.getByTestId("saved-message").getByRole("button", { name: "Turn it back on" }).click();
  await expect(access.getByRole("button", { name: "Turn off now" })).toBeVisible();
  await access.getByRole("button", { name: "Turn off now" }).click();
  await expect(access).toContainText("Portal access is off");

  // The interviewer's next request goes to sign-in.
  await ivan.goto("/");
  await expect(ivan).toHaveURL(/\/sign-in$/);

  // The user page's record link shows each change.
  await admin.getByText("Name and history").click();
  await admin.getByRole("link", { name: "Changes to this person" }).click();
  await expect(admin).toHaveURL(/record=/);
  await expect(admin.getByTestId("access-log-row").first()).toBeVisible();
  const actions = await admin.getByTestId("access-log-action").allTextContents();
  const at = (name: string) => actions.indexOf(name);
  for (const name of ["user.deactivated", "user.updated", "user.created"]) expect(actions).toContain(name);
  expect(at("user.deactivated")).toBeLessThan(at("user.updated"));
  expect(at("user.updated")).toBeLessThan(at("user.created"));
  await expect(admin.getByTestId("access-log-row").filter({ hasText: "interviewer → hiring_manager" })).toHaveCount(1);

  // The sole admin cannot remove their own admin role or deactivate themself (E01-REQ-10).
  await admin.goto("/settings/users");
  await admin.getByTestId("user-row").filter({ hasText: E2E_ADMIN_EMAIL }).getByRole("link").click();
  await expect(admin.getByRole("heading", { name: "Admin", level: 1 })).toBeVisible();
  const portalAdmin = admin.getByRole("switch", { name: "Portal admin" });
  await expect(portalAdmin).toBeChecked();
  await portalAdmin.click();
  await admin.getByRole("button", { name: "Save changes" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: LAST_ADMIN })).toBeVisible();
  // Turning off your own access asks first, and the last Portal admin is still refused.
  await admin.getByRole("button", { name: "Turn off my access" }).click();
  const asked = admin.getByRole("dialog", { name: "Turn off your access?" });
  await asked.getByRole("button", { name: "Turn off my access" }).click();
  await expect(asked.getByRole("alert").filter({ hasText: LAST_ADMIN })).toBeVisible();
  await admin.reload();
  await expect(portalAdmin).toBeChecked();
  await expect(nav(admin).getByRole("link", { name: "Settings", exact: true })).toBeVisible();

  // E07-REQ-102: the old addresses land on their Settings tab, keeping the access-log filters.
  await admin.goto("/users");
  await expect(admin).toHaveURL(/\/settings\/users$/);
  await admin.goto("/access-log?record=abc");
  await expect(admin).toHaveURL(/\/settings\/access-log\?record=abc$/);
  for (const [from, to] of [["/templates", "/settings/templates"], ["/records", "/settings/records"]] as const) {
    await admin.goto(from);
    await expect(admin).toHaveURL(new RegExp(`${to}$`));
  }

  // E07-REQ-103: 50 events a page, grouped by day, with older pages. Every view of the log is itself an event.
  for (let i = 0; i < 60; i++) await admin.request.get("/settings/access-log");
  await admin.goto("/settings/access-log");
  await expect(admin.getByTestId("access-log-row")).toHaveCount(50);
  expect(await admin.getByTestId("access-log-day").count()).toBeGreaterThanOrEqual(1);
  await admin.getByRole("link", { name: "Older →" }).click();
  await expect(admin).toHaveURL(/page=2/);
  expect(await admin.getByTestId("access-log-row").count()).toBeGreaterThan(0);
  await expect(admin.getByRole("link", { name: "← Newer" })).toBeVisible();

  await ivanContext.close();
  await adminContext.close();
});
