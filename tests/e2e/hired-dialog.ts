import { expect, type Page } from "@playwright/test";

/** A start date inside the accepted range, as the date field takes it (`YYYY-MM-DD`): `days` from today. */
export function startDateIn(days = 14): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Epic 8 story 8.1: fills the Hired dialog (start date, reason; "Close this role" unticked unless `closeRole`) and
 * presses Record hire. Opens it from Move ▾ → Record hire… unless `opened`. Returns the dialog.
 */
export async function recordHireDialog(
  page: Page,
  opts: { reason?: string; startDate?: string; closeRole?: boolean; opened?: boolean } = {},
) {
  if (!opts.opened) {
    await page.getByRole("button", { name: "Move ▾" }).click();
    await page.getByRole("menuitem", { name: "Record hire…", exact: true }).click();
  }
  const dialog = page.getByTestId("hired-dialog");
  await expect(dialog.getByLabel("Start date")).toBeVisible();
  await dialog.getByLabel("Start date").fill(opts.startDate ?? startDateIn());
  if (opts.reason !== undefined) await dialog.getByLabel("Reason", { exact: true }).fill(opts.reason);
  else if ((await dialog.getByLabel("Reason", { exact: true }).inputValue()) === "") await dialog.getByLabel("Reason", { exact: true }).fill("Decided by the consistory");
  const close = dialog.getByLabel("Close this role");
  if ((await close.count()) > 0 && (await close.isChecked()) !== (opts.closeRole ?? false)) await close.setChecked(opts.closeRole ?? false);
  await dialog.getByRole("button", { name: "Record hire", exact: true }).click();
  return dialog;
}
