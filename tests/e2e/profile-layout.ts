// The profile spec's steps on the page's layout.

import { expect, type Page } from "@playwright/test";
import { openTab, showAllSections } from "./profile-tabs";

/** The profile's tabs, sections and bars, on a laptop and a phone. */
export async function checkProfileLayout({ hm, danaUrl, chad }: { hm: Page; danaUrl: string; chad: Page }) {
  // E07-REQ-20, 21, 25: three tabs, Overview first; the pick stays in the address and survives a reload; Activity counts entries.
  await hm.goto(danaUrl);
  await expect(hm.getByRole("tab")).toHaveText([/^Overview$/, /^Application$/, /^Activity · \d+$/]);
  await expect(hm.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(hm.getByTestId("notes-card")).toBeVisible();
  // E07-REQ-27, 28, 115: an Applied candidate shows no Writeup or Committee; the strip marks stage 1 of 6.
  await expect(hm.getByTestId("writeup-card")).toHaveCount(0);
  await expect(hm.getByTestId("committee-card")).toHaveCount(0);
  await expect(hm.getByTestId("stage-strip").locator('[aria-current="step"]')).toContainText("Applied");
  await expect(hm.getByTestId("stage-strip").getByRole("listitem")).toHaveCount(6);
  // E07-REQ-31: Show all sections shows them (in this browser, until turned off again).
  await showAllSections(hm);
  await expect(hm.getByTestId("writeup-card")).toBeVisible();
  await expect(hm.getByTestId("committee-card")).toBeVisible();
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitemcheckbox", { name: "Show all sections" }).click();
  await expect(hm.getByTestId("writeup-card")).toHaveCount(0);
  await openTab(hm, "Application");
  await expect(hm).toHaveURL(/tab=application/);
  await hm.reload();
  await expect(hm.getByRole("tab", { name: "Application" })).toHaveAttribute("aria-selected", "true");
  await expect(hm.getByTestId("details-card")).toBeVisible();
  await hm.goBack();
  await expect(hm.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

  // E07-REQ-10, 13, 17, 18: three actions and ⋯ More; open=note opens the composer; a phone gets a fixed bottom bar.
  await expect(hm.getByTestId("profile-actions").getByRole("button")).toHaveText(["Move ▾", "Note"]);
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await expect(hm.getByRole("menuitem", { name: "Edit details" })).toBeVisible();
  await hm.keyboard.press("Escape");
  await expect(hm.getByTestId("more-menu")).toHaveCount(0);
  await chad.getByRole("button", { name: "More", exact: true }).click();
  await expect(chad.getByRole("menuitem")).toHaveCount(0);
  await chad.keyboard.press("Escape");
  await hm.goto(`${danaUrl}?open=note`);
  await expect(hm.getByTestId("note-dialog")).toBeVisible();
  await expect(hm).toHaveURL(danaUrl);
  await hm.keyboard.press("Escape");
  await expect(hm.getByTestId("note-dialog")).not.toBeVisible();
  // E07-REQ-17: ?open=move opens the Move menu on load.
  await hm.goto(`${danaUrl}?open=move`);
  await expect(hm.getByRole("menu", { name: "Move" })).toBeVisible();
  await hm.keyboard.press("Escape");
  await hm.setViewportSize({ width: 390, height: 844 });
  // Story 10.5: on a phone the stepper shows only the current stage's label.
  await expect(hm.getByTestId("stage-strip").locator('[aria-current="step"]')).toContainText("Applied");
  const noteBox = await hm.getByRole("button", { name: "Note", exact: true }).boundingBox();
  expect(noteBox!.height).toBeGreaterThanOrEqual(44);
  expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(844);
  await hm.mouse.wheel(0, 1500);
  const after = await hm.getByRole("button", { name: "Note", exact: true }).boundingBox();
  expect(after!.y).toBe(noteBox!.y);
  // Story 10.5: scrolled to the end, the last card ends above the action bar (and the tab bar, whose height is var(--tabbar-h)).
  await hm.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const end = await hm.evaluate(() => {
    const panel = document.getElementById("profile-panel")!;
    const last = panel.lastElementChild as HTMLElement;
    const bar = document.querySelector<HTMLElement>('[data-testid="profile-actions"]')!;
    return { lastBottom: last.getBoundingClientRect().bottom, barTop: bar.getBoundingClientRect().top, barBottom: bar.getBoundingClientRect().bottom, tabTop: document.querySelector<HTMLElement>('nav[aria-label="Sections"]')!.getBoundingClientRect().top };
  });
  expect(end.lastBottom).toBeLessThanOrEqual(end.barTop);
  expect(end.barBottom).toBeLessThanOrEqual(end.tabTop + 1);
  await hm.setViewportSize({ width: 1280, height: 720 });
  // Story 10.7 fix: at 1280 wide nothing scrolls under the sticky Properties panel (Writeup and Committee sit in the left column).
  await hm.goto(danaUrl);
  await showAllSections(hm);
  await expect(hm.getByTestId("committee-card")).toBeVisible();
  await hm.evaluate(() => window.scrollTo(0, 400));
  const [panel, writeupBox, committeeBox] = await Promise.all(
    ["side-panel", "writeup-card", "committee-card"].map((id) => hm.getByTestId(id).boundingBox()),
  );
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(panel).not.toBeNull();
  expect(overlaps(panel!, writeupBox!)).toBe(false);
  expect(overlaps(panel!, committeeBox!)).toBe(false);
  await hm.getByRole("button", { name: "More", exact: true }).click();
  await hm.getByRole("menuitemcheckbox", { name: "Show all sections" }).click();
}
