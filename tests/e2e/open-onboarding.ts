import { expect, type Locator, type Page } from "@playwright/test";

/** From a Hired candidate's profile to their onboarding page, by the summary's link (story 20.2). */
export async function openOnboarding(page: Page): Promise<Locator> {
  await page.getByTestId("onboarding-section").getByRole("link", { name: "Open onboarding" }).click();
  const person = page.getByTestId("new-hire");
  await expect(person).toBeVisible();
  return person;
}
