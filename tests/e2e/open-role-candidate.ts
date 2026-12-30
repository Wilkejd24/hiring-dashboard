import { expect, type Page } from "@playwright/test";

/** A new role, opened by someone signed in, and a candidate added to it. */

export async function newOpenRole(page: Page, title: string) {
  await page.goto("/roles");
  await page.getByRole("button", { name: "+ New role" }).click();
  await page.getByTestId("new-role-dialog").getByLabel("Title").fill(title);
  await page.getByTestId("new-role-dialog").getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/setup$/);
  const roleUrl = page.url().replace(/\/setup$/, "");
  await page.getByRole("button", { name: "Role menu" }).click();
  await page.getByRole("menuitem", { name: "Open role…" }).click();
  await page.getByTestId("status-dialog").getByRole("button", { name: "Open role" }).click();
  await expect(page.getByTestId("role-status").first()).toHaveText("Open");
  return roleUrl;
}

export async function addCandidate(page: Page, roleUrl: string, name: string, email: string) {
  await page.goto(roleUrl);
  await page.getByRole("button", { name: "+ Add candidate" }).click();
  const dialog = page.getByTestId("add-candidate-dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Email address").fill(email);
  await dialog.getByRole("button", { name: "Add candidate" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}
