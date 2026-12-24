import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_EMAIL_FILE } from "../../playwright.config";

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

/**
 * Signs in through the emailed (captured) link. Opening the link is limited to 5 a minute per address and the
 * limit lasts a full minute, so late in a full run the earlier specs may have used it up: the open is retried
 * for up to 2.5 minutes (callers allow for that in their timeout).
 */
async function signIn(page: Page, email: string) {
  const before = (await emailsTo(email)).length;
  await page.goto("/sign-in");
  await page.getByLabel("Church email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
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

/** The stage names in the editor, in order. */
function order(page: Page): Promise<string[]> {
  return page
    .getByTestId("stage-row")
    .locator("input[type=text]")
    .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
}

function center(box: { x: number; y: number; width: number; height: number }, at = 0.5) {
  return { x: box.x + box.width / 2, y: box.y + box.height * at };
}

/** Presses the mouse on stage `from`'s handle (1-based) and moves to `at` of stage `over`'s row height. */
async function mouseDragTo(page: Page, from: number, over: number, at: number) {
  const handle = page.getByTestId("stage-drag-handle").nth(from - 1);
  // The page can be scrolled (a click lower down scrolls it): bring the rows into view first.
  await handle.scrollIntoViewIfNeeded();
  const start = center((await handle.boundingBox())!);
  const end = center((await page.getByTestId("stage-row").nth(over - 1).boundingBox())!, at);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, end.y, { steps: 12 });
}

/** A whole mouse drag: press, move, release. */
async function mouseDrag(page: Page, from: number, over: number, at: number) {
  await mouseDragTo(page, from, over, at);
  await page.mouse.up();
}

/** Scrolls `target` to the middle of the screen, once it is showing. */
async function centre(target: Locator) {
  await expect(target).toBeVisible();
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
}

/** A touch drag through the DevTools protocol (touchStart, touchMove, then touchEnd or touchCancel). */
async function touchDrag(page: Page, from: number, over: number, at: number, finish: "touchEnd" | "touchCancel" = "touchEnd",
  beforeFinish?: () => Promise<void>,
) {
  const cdp = await page.context().newCDPSession(page);
  const start = center((await page.getByTestId("stage-drag-handle").nth(from - 1).boundingBox())!);
  const end = center((await page.getByTestId("stage-row").nth(over - 1).boundingBox())!, at);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y }] });
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    const y = start.y + ((end.y - start.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x, y }] });
  }
  await beforeFinish?.();
  await cdp.send("Input.dispatchTouchEvent", { type: finish, touchPoints: [] });
  await cdp.detach();
}

const STYLE_PROPS = [
  "background-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "color",
  "text-decoration-line",
  "text-decoration-thickness",
] as const;

type Styles = Record<(typeof STYLE_PROPS)[number] | "cursor", string> & { hovered: boolean };

function stylesOf(el: Element, props: readonly string[]): Styles {
  const s = getComputedStyle(el);
  const out: Record<string, string | boolean> = { cursor: s.cursor, hovered: el.matches(":hover") };
  for (const p of props) out[p] = s.getPropertyValue(p);
  return out as Styles;
}

/** The computed styles of a control at rest (pointer parked away) and under the pointer. */
async function restAndHover(page: Page, control: Locator): Promise<{ rest: Styles; hover: Styles }> {
  await control.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const rest = await control.evaluate(stylesOf, STYLE_PROPS);
  await control.hover();
  await page.waitForTimeout(200); // hover colours ease in over 120ms (DESIGN.md "Motion")
  const hover = await control.evaluate(stylesOf, STYLE_PROPS);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  return { rest, hover };
}

/** The properties that differ under the pointer; a thicker underline counts only when there is one to see. */
function changed(rest: Styles, hover: Styles): string[] {
  return STYLE_PROPS.filter(
    (p) => rest[p] !== hover[p] && !(p === "text-decoration-thickness" && hover["text-decoration-line"] === "none"),
  );
}

/**
 * REQ-03, REQ-04: every visible enabled button, link and summary on the page has a
 * pointer cursor and at least one computed-style change under the pointer.
 */
async function sweep(page: Page, name: string): Promise<string[]> {
  await expect(page.locator("h1").first(), name).toBeVisible();
  const count = await page.evaluate(() => {
    document.querySelectorAll("[data-sweep]").forEach((el) => el.removeAttribute("data-sweep"));
    const controls = Array.from(document.querySelectorAll<HTMLElement>("button, a[href], summary")).filter((el) => {
      if ((el as HTMLButtonElement).disabled) return false;
      const r = el.getBoundingClientRect();
      return el.checkVisibility() && r.width > 1 && r.height > 1;
    });
    controls.forEach((el, i) => el.setAttribute("data-sweep", String(i)));
    return controls.length;
  });
  expect(count, `${name}: controls to check`).toBeGreaterThan(0);
  const problems: string[] = [];
  for (let i = 0; i < count; i++) {
    const control = page.locator(`[data-sweep="${i}"]`);
    const label = `${name}: <${await control.evaluate((el) => el.tagName.toLowerCase())}> "${((await control.textContent()) ?? "").trim().slice(0, 40)}"`;
    const { rest, hover } = await restAndHover(page, control);
    if (rest.hovered) problems.push(`${label}: hovered at rest`);
    if (rest.cursor !== "pointer") problems.push(`${label}: cursor ${rest.cursor}`);
    if (!hover.hovered) problems.push(`${label}: not hovered`);
    // The selected part of a segmented control does nothing when clicked, so it has no hover look.
    const selected = await control.evaluate((el) => el.matches('[role="group"] > button[aria-pressed="true"]'));
    if (!selected && changed(rest, hover).length === 0) problems.push(`${label}: no hover change`);
  }
  return problems;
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
  // (b) touch steps drive Chromium's DevTools touch events, so they run in Chromium only;
  // the opt-in WebKit run (E2E_WEBKIT=1) makes the same move with the mouse. Touch in Safari is a manual check.
  if (browserName === "chromium") {
    // (b) REQ-01, touch: drag stage 4's handle above stage 2; the page does not scroll.
    const touchContext = await browser.newContext({ hasTouch: true, storageState: await adminContext.storageState() });
    const touch = await touchContext.newPage();
    await touch.goto(setupUrl);
    await expect(touch.getByTestId("stage-row")).toHaveCount(6);
    // Touch events land on whatever is on screen at that point: centre the handle first (the lower ones start
    // below the fold, and after a scroll the upper ones can sit under the sticky header).
    await centre(touch.getByTestId("stage-drag-handle").nth(3));
    const scrollBefore = await touch.evaluate(() => window.scrollY);
    await touchDrag(touch, 4, 2, 0.2);
    await expect.poll(() => order(touch)).toEqual(afterTouch);
    await expect(touch.getByText("Stages saved.")).toBeVisible();
    expect(await touch.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // Cancel by pointercancel (touchCancel): the order returns to the drag start; nothing is saved.
    await touch.reload();
    expect(await order(touch)).toEqual(afterTouch);
    const cancelPosts: string[] = [];
    touch.on("request", (r) => {
      if (r.method() === "POST") cancelPosts.push(r.url());
    });
    await centre(touch.getByTestId("stage-drag-handle").nth(0));
    const scrollBeforeCancel = await touch.evaluate(() => window.scrollY);
    await touchDrag(touch, 1, 3, 0.8, "touchCancel", async () => {
      // Mid-drag the row has moved locally.
      await expect.poll(() => order(touch)).toEqual([afterTouch[1], afterTouch[2], afterTouch[0], ...afterTouch.slice(3)]);
    });
    await expect.poll(() => order(touch)).toEqual(afterTouch);
    await touch.waitForTimeout(500);
    expect(cancelPosts).toEqual([]);
    expect(await touch.evaluate(() => window.scrollY)).toBe(scrollBeforeCancel);
    await expect(touch.getByText("Stages saved.")).toHaveCount(0);
    await touchContext.close();
    await admin.reload();
    expect(await order(admin)).toEqual(afterTouch);

  } else {
    await mouseDrag(admin, 4, 2, 0.2);
    await expect.poll(() => order(admin)).toEqual(afterTouch);
    await expect(admin.getByText("Stages saved.")).toBeVisible();
    await admin.reload();
    expect(await order(admin)).toEqual(afterTouch);
  }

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

  // Icon button (stage ↑ ↓ ✕): surface-sunken background on hover; disabled: not-allowed, no change.
  const icon = await restAndHover(admin, downs.first());
  expect(icon.rest.cursor).toBe("pointer");
  expect(icon.hover["background-color"]).toBe("rgb(239, 237, 234)");
  const disabledIcon = await restAndHover(admin, ups.first());
  expect(disabledIcon.rest.cursor).toBe("not-allowed");
  expect(changed(disabledIcon.rest, disabledIcon.hover)).toEqual([]);

  // (d) REQ-01, past Draft: open the role; a drag waits for Save stages and makes version 2.
  await admin.getByRole("button", { name: "Role menu" }).click();
  await admin.getByRole("menuitem", { name: "Open role…" }).click();
  await admin.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(admin.getByTestId("role-status").first()).toHaveText("Open");
  await admin.goto(setupUrl);
  const afterOpenDrag = ["Committee review", "Committee interview", ...afterKeys.slice(2)];
  await mouseDrag(admin, 1, 2, 0.8);
  await expect.poll(() => order(admin)).toEqual(afterOpenDrag);
  await expect(admin.getByTestId("unsaved-banner")).toContainText("unsaved stage changes");
  // Discard changes restores the saved order.
  await admin.getByRole("button", { name: "Discard changes" }).click();
  await expect(admin.getByTestId("unsaved-banner")).toHaveCount(0);
  expect(await order(admin)).toEqual(afterKeys);
  await mouseDrag(admin, 1, 2, 0.8);
  await expect.poll(() => order(admin)).toEqual(afterOpenDrag);
  await expect(admin.getByTestId("unsaved-banner")).toBeVisible();

  // Text button ("Discard changes"): underline thickens to 2px on hover, colour unchanged.
  const text = await restAndHover(admin, admin.getByRole("button", { name: "Discard changes" }));
  expect(text.rest.cursor).toBe("pointer");
  expect(text.hover["text-decoration-line"]).toBe("underline");
  expect(text.hover["text-decoration-thickness"]).toBe("2px");
  expect(text.hover.color).toBe(text.rest.color);

  // Primary ("Save stages"): fill and border in the module's hover color.
  const primary = await restAndHover(admin, admin.getByRole("button", { name: "Save stages" }));
  expect(primary.rest.cursor).toBe("pointer");
  expect(primary.hover["background-color"]).toBe(ACCENT_HOVER);
  expect(primary.hover["border-top-color"]).toBe(ACCENT_HOVER);

  await admin.getByRole("button", { name: "Save stages" }).click();
  await expect(admin.getByText("Stages saved.")).toBeVisible();
  await admin.reload();
  expect(await order(admin)).toEqual(afterOpenDrag);

  // Secondary ("Role status ▾"): Alabaster background on hover.
  const secondary = await restAndHover(admin, admin.getByRole("button", { name: "Role menu" }));
  expect(secondary.rest.cursor).toBe("pointer");
  expect(secondary.rest["background-color"]).toBe("rgb(255, 255, 255)");
  expect(secondary.hover["background-color"]).toBe(SURFACE_SUBTLE);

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
