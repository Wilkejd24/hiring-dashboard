import { expect, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { E2E_BASE_URL } from "../../playwright.config";
import { signJobToken } from "../../data/core/job-token";

/** Story 9.4: a message a person sends waits 5 minutes as Scheduled (E09-REQ-11). Helpers for the specs that need it sent. */

const E2E_FILE_LINK_SECRET = "e2e-only-file-link-secret-0123456789abcdefghijklmnop";

/** The Messages card's row for a held message: Scheduled with its countdown, Cancel message and Send now. */
export async function expectHeld(row: Locator) {
  await expect(row.getByTestId("message-status")).toHaveText("Scheduled");
  await expect(row.getByTestId("message-held")).toContainText(/Sending in \d+:\d\d/);
}

/** Sends a held message at once (E09-REQ-13) and waits for its row to say Sent. */
export async function sendHeldNow(row: Locator) {
  await expectHeld(row);
  await row.getByRole("button", { name: "Send now" }).click();
  await expect(row.getByTestId("message-status")).toHaveText("Sent");
}

/**
 * Runs the one-minute tick's release the way the Worker does: the holds are made due, then POST
 * /internal/message-release with a 60-second `message_release` token. Returns the answer's counts.
 */
export async function releaseHeldMessages(pool: Pool): Promise<{ released: number; failed: number; cancelled: number }> {
  await pool.query(`UPDATE message SET send_after = now() - interval '1 minute' WHERE status::text = 'scheduled'`);
  const token = await signJobToken("message_release", new Date(), E2E_FILE_LINK_SECRET);
  const response = await fetch(`${E2E_BASE_URL}/internal/message-release`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
  expect(response.status).toBe(200);
  return (await response.json()) as { released: number; failed: number; cancelled: number };
}
