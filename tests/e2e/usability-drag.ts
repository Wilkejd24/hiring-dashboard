// Dragging stages with a mouse or a finger, for the usability spec.

import { expect, type Locator, type Page, type Browser, type BrowserContext } from "@playwright/test";

/** The stage names in the editor, in order. */
export function order(page: Page): Promise<string[]> {
  return page
    .getByTestId("stage-row")
    .locator("input[type=text]")
    .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
}
export function center(box: { x: number; y: number; width: number; height: number }, at = 0.5) {
  return { x: box.x + box.width / 2, y: box.y + box.height * at };
}
/** Presses the mouse on stage `from`'s handle (1-based) and moves to `at` of stage `over`'s row height. */
export async function mouseDragTo(page: Page, from: number, over: number, at: number) {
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
export async function mouseDrag(page: Page, from: number, over: number, at: number) {
  await mouseDragTo(page, from, over, at);
  await page.mouse.up();
}
/** Scrolls `target` to the middle of the screen, once it is showing. */
export async function centre(target: Locator) {
  await expect(target).toBeVisible();
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
}
/** A touch drag through the DevTools protocol (touchStart, touchMove, then touchEnd or touchCancel). */
export async function touchDrag(page: Page, from: number, over: number, at: number, finish: "touchEnd" | "touchCancel" = "touchEnd",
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

/** REQ-01 by touch: the drag, the page holding still, and a cancel. */
export async function checkTouchDrag({ browserName, browser, adminContext, setupUrl, afterTouch, admin }: { browserName: "chromium" | "firefox" | "webkit"; browser: Browser; adminContext: BrowserContext; setupUrl: string; afterTouch: string[]; admin: Page }) {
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
}
