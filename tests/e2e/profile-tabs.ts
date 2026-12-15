import { expect, type Page } from "@playwright/test";

/** Story 9: the profile's three tabs. Picks one and waits until it is selected. */
export async function openTab(page: Page, name: "Overview" | "Application" | "Activity") {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}`) });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}
