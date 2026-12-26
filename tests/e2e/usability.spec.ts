import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../playwright.config";
import { emailsTo } from "./outbox";
import { order, mouseDragTo, mouseDrag, checkTouchDrag } from "./usability-drag";
import { sweep, checkEditorHovers } from "./usability-hover";

/**
 * Story "Staff app usability pass": drag to reorder stages (mouse and touch), the
 * ↑/↓ buttons by keyboard, and a pointer cursor, hover change and focus ring on
 * every enabled control (DESIGN.md "Interactive states"). Synthetic data only.
 */

const CONFIRMATION = "If that address belongs to a staff account, a sign-in link is on its way.";
const ROLE = "Worship Coordinator";
const DEFAULTS = ["Applied", "Interview", "Committee review", "Committee interview", "Committee vote", "Consistory vote"];

const ACCENT_HOVER = "rgb(52, 84, 79)"; // --accent-hover, Hiring's (story 19.5)
const SURFACE_SUBTLE = "rgb(250, 249, 247)"; // --surface-subtle
const ALABASTER = "rgb(235, 224, 201)";
const CHARCOAL = "rgb(48, 47, 46)";

/**
 * Signs in through the emailed (captured) link. Opening the link is limited to 5 a minute per address and the
 * limit lasts a full minute, so late in a full run the earlier specs may have used it up: the open is retried
 * for up to 2.5 minutes (callers allow for that in their timeout).
 */
async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status")).toContainText(CONFIRMATION);
  await expect.poll(async () => (await emailsTo(email)).length).toBeGreaterThan(before);
  const link = (await emailsTo(email)).at(-1)!.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)![0];
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await page.goto(link);
    if (response?.status() !== 429) break;
    await page.waitForTimeout(5_000);
  }
  await expect(page).toHaveURL(/\/(roles)?$/);
  // Managers land on Needs you (story 7.6); these specs start from the Roles list.
  await page.goto("/roles");
}

test("stages reorder by drag and keyboard; every control looks clickable (staff app usability pass)", async ({ browser, browserName }) => {
  test.setTimeout(300_000);

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  // On an empty database this first link request creates the admin.
  await signIn(admin, E2E_ADMIN_EMAIL);

  // A Draft role with the default stages.
  await admin.getByRole("button", { name: "+ New role" }).click();
  await admin.getByTestId("new-role-dialog").getByLabel("Title").fill(ROLE);
  await admin.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(admin).toHaveURL(/\/setup$/);
  const roleUrl = admin.url().replace(/\/setup$/, "");
  // Story 21: the stage editor is step 3 of the Setup tab.
  const setupUrl = `${roleUrl}/setup?step=3`;
  await admin.goto(setupUrl);
  await expect(admin.getByTestId("stage-row")).toHaveCount(6);
  expect(await order(admin)).toEqual(DEFAULTS);
  await expect(admin.getByTestId("stage-drag-handle")).toHaveCount(6);
  await expect(admin.getByTestId("stage-drag-handle").first()).toHaveCSS("cursor", "grab");
  await expect(admin.getByTestId("stage-drag-handle").first()).toHaveCSS("touch-action", "none");

  // (a) REQ-01, Draft: drag stage 1 below stage 3 saves at once and survives a reload.
  const afterMouse = ["Interview", "Committee review", "Applied", "Committee interview", "Committee vote", "Consistory vote"];
  await mouseDrag(admin, 1, 3, 0.8);
  await expect.poll(() => order(admin)).toEqual(afterMouse);
  await expect(admin.getByText("Stages saved.")).toBeVisible();
  await admin.reload();
  expect(await order(admin)).toEqual(afterMouse);

  // Esc mid-drag returns the order at drag start; nothing is saved.
  await mouseDragTo(admin, 1, 2, 0.8);
  await expect.poll(() => order(admin)).toEqual(["Committee review", "Interview", ...afterMouse.slice(2)]);
  await expect(admin.getByTestId("stage-row").nth(1)).toHaveClass(/bg-accent-soft/);
  await admin.keyboard.press("Escape");
  await expect.poll(() => order(admin)).toEqual(afterMouse);
  await admin.mouse.up();
  await expect(admin.getByText("Stages saved.")).toHaveCount(0);
  await admin.reload();
  expect(await order(admin)).toEqual(afterMouse);

  // Drop in place: no save call, no message.
  const posts: string[] = [];
  const onRequest = (r: { method(): string; url(): string }) => {
    if (r.method() === "POST") posts.push(r.url());
  };
  admin.on("request", onRequest);
  await mouseDrag(admin, 2, 2, 0.5);
  await admin.waitForTimeout(500);
  admin.off("request", onRequest);
  expect(posts).toEqual([]);
  await expect(admin.getByText("Stages saved.")).toHaveCount(0);
  expect(await order(admin)).toEqual(afterMouse);

  const afterTouch = ["Interview", "Committee interview", "Committee review", "Applied", "Committee vote", "Consistory vote"];
  await checkTouchDrag({ browserName, browser, adminContext, setupUrl, afterTouch, admin });

  // (c) REQ-02, keyboard: Enter, then Space, on "Move Interview down".
  const down = admin.getByRole("button", { name: "Move Interview down" });
  await down.focus();
  await admin.keyboard.press("Enter");
  await expect.poll(() => order(admin)).toEqual(["Committee interview", "Interview", ...afterTouch.slice(2)]);
  await expect(admin.getByText("Stages saved.")).toBeVisible();
  await expect(down).toBeEnabled();
  await down.focus();
  await admin.keyboard.press("Space");
  const afterKeys = ["Committee interview", "Committee review", "Interview", "Applied", "Committee vote", "Consistory vote"];
  await expect.poll(() => order(admin)).toEqual(afterKeys);
  await expect(admin.getByText("Stages saved.")).toBeVisible();
  await admin.reload();
  expect(await order(admin)).toEqual(afterKeys);
  const ups = admin.getByRole("button", { name: /^Move .+ up$/ });
  const downs = admin.getByRole("button", { name: /^Move .+ down$/ });
  await expect(ups.first()).toBeDisabled();
  await expect(downs.last()).toBeDisabled();
  await expect(ups.nth(1)).toBeEnabled();
  await expect(downs.first()).toBeEnabled();

  await checkEditorHovers({ admin, downs, ups, setupUrl, afterKeys, ACCENT_HOVER, SURFACE_SUBTLE });

  // A candidate, for the profile page.
  await admin.goto(roleUrl);
  await admin.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = admin.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill("Avery Example");
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(admin.getByRole("heading", { name: "Avery Example", level: 1 })).toBeVisible();
  const profileUrl = admin.url();

  // (e) REQ-03, REQ-04: the style sweep over the staff pages.
  const problems: string[] = [];
  for (const [name, url] of [
    ["Home", "/"],
    ["Today", "/today"],
    ["Role candidates", roleUrl],
    ["Role setup", setupUrl],
    ["Profile", profileUrl],
    ["People", "/settings/users"],
    ["Access log", "/settings/access-log"],
    ["Templates", "/settings/templates"],
  ] as const) {
    await admin.goto(url);
    problems.push(...(await sweep(admin, name)));
  }
  expect(problems).toEqual([]);

  // REQ-05: Tab to a link and to a button shows the 2px --brand ring, 2px offset. The filled menu has its own (19.6).
  await admin.goto("/roles");
  await expect(admin.getByRole("button", { name: "+ New role" })).toBeVisible();
  const focused: Record<string, { outline: string; offset: string }> = {};
  for (let i = 0; i < 60 && !(focused.A && focused.BUTTON); i++) {
    await admin.keyboard.press("Tab");
    const now = await admin.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !el.matches(":focus-visible") || !el.closest("main")) return null;
      const s = getComputedStyle(el);
      return { tag: el.tagName, outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`, offset: s.outlineOffset };
    });
    if (now && (now.tag === "A" || now.tag === "BUTTON") && !focused[now.tag]) focused[now.tag] = { outline: now.outline, offset: now.offset };
  }
  const ring = { outline: "2px solid rgb(63, 102, 99)", offset: "2px" }; // --brand, Hiring's (DESIGN.md "Focus")
  expect(focused).toEqual({ A: ring, BUTTON: ring });

  await adminContext.close();
});

/**
 * Epic 7 story 3 (E07-REQ-94..99): the staff header is one short row on a phone,
 * with a menu and a search button; laptops keep inline navigation and a name menu.
 */
test("compact header: one row under 760px, menu and search buttons, Escape closes, laptop keeps inline nav", async ({ browser }) => {
  // The sign-in retries a rate-limited link open every 5 seconds for up to 2.5 minutes, twice here, so it needs more than the 30 second default.
  test.setTimeout(420_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await signIn(page, E2E_ADMIN_EMAIL);

  // E07-REQ-97: the banner reads "Test data only" on one line.
  const banner = page.getByTestId("test-data-banner");
  if (await banner.count()) {
    await expect(banner.locator("span:visible")).toHaveText("Test data only");
    expect((await banner.boundingBox())!.height).toBeLessThan(40);
  }

  // E07-REQ-94, E10-REQ-0203: the top bar is one row of at most 64px (56px by design).
  const header = page.locator("header").first();
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(64);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  // E10-REQ-0203: navigation is the bottom tab bar on a phone.
  // Story 19.2: inside Hiring its pages are the tabs; Home has Home and the modules (story 20.2). Settings is the gear
  // in the top bar (story 19.6).
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Home", "Today", "Roles", "Search"]);
  const gear = header.getByRole("link", { name: "Settings" });
  await expect(gear).toBeVisible();
  expect((await gear.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  expect((await gear.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await sections.getByRole("link", { name: "Home" }).click();
  await expect(sections.getByRole("link")).toHaveText(["Home", "Hiring", "Onboarding", "Receipts", "Comms"]);
  await expect(page.getByRole("button", { name: "Search candidates" })).toHaveCount(0);
  await sections.getByRole("link", { name: "Hiring" }).click();
  await expect(page).toHaveURL(/\/today$/);

  // E07-REQ-95/99: the menu holds name, "Portal admin" (or their address) and Sign out; Escape closes it, focus returns.
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator("#header-menu-panel");
  await expect(panel.getByTestId("app-role")).toHaveText("Portal admin");
  await expect(panel.getByRole("button", { name: "Sign out" })).toBeVisible();
  // Focus stays inside the panel when tabbing past its last control.
  await panel.getByRole("button", { name: "Sign out" }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("[data-testid=header-menu]"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(menu).toBeFocused();
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(64);

  // E07-REQ-96: the search button shows a full-width field with focus; Escape closes it.
  const search = page.getByRole("button", { name: "Search candidates" });
  await search.click();
  const box = page.getByRole("searchbox", { name: "Search candidates" });
  await expect(box).toBeFocused();
  expect((await page.getByTestId("header-search").boundingBox())!.width).toBeGreaterThan(300);
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await search.click();
  await page.getByRole("searchbox", { name: "Search candidates" }).fill("Zzzzqq");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Zzzzqq/);
  await context.close();

  // E07-REQ-98: on a laptop the navigation and search are inline and Sign out sits in the name menu.
  const laptop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const wide = await laptop.newPage();
  await signIn(wide, E2E_ADMIN_EMAIL);
  await expect(wide.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Roles" })).toBeVisible();
  await expect(wide.getByRole("searchbox", { name: "Search candidates" })).toBeVisible();
  await expect(wide.getByRole("button", { name: "Sign out" })).toBeHidden();
  await wide.getByTestId("header-menu-button").click();
  await expect(wide.getByRole("button", { name: "Sign out" })).toBeVisible();
  await laptop.close();
});
