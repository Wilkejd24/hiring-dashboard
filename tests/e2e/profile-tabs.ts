import { expect, type Page } from "@playwright/test";

/** Story 9: the profile's three tabs. Picks one and waits until it is selected. */
export async function openTab(page: Page, name: "Overview" | "Application" | "Activity") {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}`) });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** Story 11 (E07-REQ-31): turns on ⋯ More → Show all sections in this browser (a no-op when already on), so an early-stage profile shows every section. */
export async function showAllSections(page: Page) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  const item = page.getByRole("menuitemcheckbox", { name: "Show all sections" });
  if ((await item.getAttribute("aria-checked")) === "true") await page.keyboard.press("Escape");
  else await item.click();
}
