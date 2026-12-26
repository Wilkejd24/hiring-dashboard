// The check that every control looks clickable, for the usability spec.

import { expect, type Locator, type Page } from "@playwright/test";
import { order, mouseDrag } from "./usability-drag";

export const STYLE_PROPS = [
  "background-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "color",
  "text-decoration-line",
  "text-decoration-thickness",
] as const;
export type Styles = Record<(typeof STYLE_PROPS)[number] | "cursor", string> & { hovered: boolean };
export function stylesOf(el: Element, props: readonly string[]): Styles {
  const s = getComputedStyle(el);
  const out: Record<string, string | boolean> = { cursor: s.cursor, hovered: el.matches(":hover") };
  for (const p of props) out[p] = s.getPropertyValue(p);
  return out as Styles;
}
/** The computed styles of a control at rest (pointer parked away) and under the pointer. */
export async function restAndHover(page: Page, control: Locator): Promise<{ rest: Styles; hover: Styles }> {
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
export function changed(rest: Styles, hover: Styles): string[] {
  return STYLE_PROPS.filter(
    (p) => rest[p] !== hover[p] && !(p === "text-decoration-thickness" && hover["text-decoration-line"] === "none"),
  );
}
/**
 * REQ-03, REQ-04: every visible enabled button, link and summary on the page has a
 * pointer cursor and at least one computed-style change under the pointer.
 */
export async function sweep(page: Page, name: string): Promise<string[]> {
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

/** The stage editor's buttons on hover, before and after the role is past Draft. */
export async function checkEditorHovers({ admin, downs, ups, setupUrl, afterKeys, ACCENT_HOVER, SURFACE_SUBTLE }: { admin: Page; downs: Locator; ups: Locator; setupUrl: string; afterKeys: string[]; ACCENT_HOVER: "rgb(52, 84, 79)"; SURFACE_SUBTLE: "rgb(250, 249, 247)" }) {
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
}
