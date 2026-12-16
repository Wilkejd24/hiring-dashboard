import type { Page } from "@playwright/test";

/** Story 15.1: fills the application's required contact details (made-up phone and address). */
export async function fillContact(page: Page, name: string, email: string) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  await page.getByRole("textbox", { name: "First name", exact: true }).fill(first);
  await page.getByRole("textbox", { name: "Last name", exact: true }).fill(rest.join(" "));
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("textbox", { name: "Phone", exact: true }).fill("(630) 555-0142");
  await page.getByRole("textbox", { name: "Street address", exact: true }).fill("100 Example Street");
  await page.getByRole("textbox", { name: "City", exact: true }).fill("Springfield");
  await page.getByRole("combobox", { name: "State", exact: true }).selectOption("IL");
  await page.getByRole("textbox", { name: "ZIP code", exact: true }).fill("62701");
}

/** Story 15.1: from a job posting, opens the application page with its Apply link. */
export async function openApplication(page: Page) {
  await page.getByRole("link", { name: "Apply for this job" }).first().click();
  await page.waitForURL(/\/jobs\/[0-9a-f-]+\/apply(\?|$)/);
}
