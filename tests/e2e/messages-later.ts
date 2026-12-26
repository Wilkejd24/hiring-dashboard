// The messages spec's steps after a message is sent.

import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { expectHeld, sendHeldNow, releaseHeldMessages } from "./message-hold";
import { emailsTo } from "./outbox";
import { Pool } from "pg";
import { signInToRoles as signIn } from "./sign-in-by-link";
import { addCandidate } from "./messages-setup";

/** Cancel within the hold, then send it again. */
export async function checkCancelAndSend({ fredCard, HM_NAME, hm, send, dialog, yesterdayIso }: { fredCard: Locator; HM_NAME: "Mona Messenger"; hm: Page; send: Locator; dialog: Locator; yesterdayIso: string }) {
  // Story 9.4 (E09-REQ-12): Cancel within the hold; it is Cancelled, never sent. Then send it again, and Send now.
  const cancelledRow = fredCard.getByTestId("message").first();
  await expectHeld(cancelledRow);
  await cancelledRow.getByRole("button", { name: "Cancel message" }).click();
  await expect(cancelledRow.getByTestId("message-status")).toHaveText("Cancelled");
  await expect(cancelledRow.getByTestId("message-cancelled")).toHaveText(`Cancelled by ${HM_NAME}. It was never sent.`);
  await expect(cancelledRow.getByRole("button", { name: "Send now" })).toHaveCount(0);
  await hm.getByRole("button", { name: "Message", exact: true }).click();
  await send.getByLabel("Subject").fill("Thanks for applying");
  await send.getByLabel("Message").fill("Hi Fred, thanks for applying.");
  await send.getByRole("button", { name: "Send", exact: true }).click();
  await expect(send).toBeHidden();
  await sendHeldNow(fredCard.getByTestId("message").first());
  expect(await emailsTo("fred.fresh.e2e@example.org")).toHaveLength(1);
  await fredCard.getByRole("button", { name: "Log contact" }).click();
  await dialog.getByLabel("Date").fill(yesterdayIso);
  await dialog.getByRole("button", { name: "Log contact" }).click();
  await expect(dialog).toBeHidden();
  await expect(fredCard.getByTestId("logged-contact")).toHaveCount(1);
  await expect(fredCard.locator("li").first()).toHaveAttribute("data-testid", "message");
  await expect(fredCard.locator("li").last()).toHaveAttribute("data-testid", "logged-contact");
}

/** A stuck message, what an interviewer sees, a failed decline message and a stage's suggested template. */
export async function checkResendDeclineAndTemplate({ pool, hm, row, CANDIDATE_EMAIL, browser, IVY_EMAIL, samUrl, roleUrl, ROLE }: { pool: Pool; hm: Page; row: Locator; CANDIDATE_EMAIL: "sam.rivera.e2e@example.org"; browser: Browser; IVY_EMAIL: "ivy.interviewer@example.org"; samUrl: string; roleUrl: string; ROLE: "Children's Director" }) {
  // Story 6.10: a message stuck Sending 23 hours or more is sent again only after confirming, with a new key.
  const { rows: stuckRows } = await pool.query<{ id: string }>(
    `UPDATE message SET status = 'sending', sent_at = NULL, provider_id = NULL, updated_at = now() - interval '30 hours', created_at = now() - interval '30 hours'
     WHERE subject = 'A quick update' RETURNING id`,
  );
  const stuckId = stuckRows[0].id;
  await hm.reload();
  await expect(row.getByTestId("message-unconfirmed")).toHaveText("Not confirmed: this message may have reached the candidate.");
  await expect(row.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await row.getByRole("button", { name: "Send again" }).click();
  const resend = hm.getByTestId("resend-dialog");
  const confirmResend = resend.getByRole("button", { name: "Send again" });
  await expect(confirmResend).toBeDisabled();
  await resend.getByLabel("I've checked the candidate didn't receive it").check();
  await confirmResend.click();
  await expect(resend).toBeHidden();
  await expect(row.getByTestId("message-status")).toHaveText("Sent");
  await expect.poll(async () => (await emailsTo(CANDIDATE_EMAIL)).length).toBe(2);
  expect((await emailsTo(CANDIDATE_EMAIL))[1]).toMatchObject({ subject: "A quick update", idempotencyKey: `${stuckId}/2` });

  // D7: the interviewer sees the message but has no Send message.
  const ivy = await (await browser.newContext()).newPage();
  await signIn(ivy, IVY_EMAIL);
  await ivy.goto(`${samUrl}?tab=activity`);
  const ivyCard = ivy.getByTestId("activity");
  await expect(ivyCard.getByTestId("message-subject")).toHaveText("A quick update");
  await expect(ivy.getByRole("button", { name: "Message", exact: true })).toHaveCount(0);
  await expect(ivyCard.getByTestId("messages-not-sender")).toBeVisible();

  // Story 13 (E07-REQ-52, 53): the decline is recorded, then the message is sent; when the send fails the decline stays and Retry sends it.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Tess Decline", "tess.decline@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Decline…", exact: true }).click();
  const declineDialog = hm.getByTestId("move-dialog");
  await declineDialog.getByLabel("Reason").fill("Not a fit for this role");
  await expect(declineDialog.getByRole("button", { name: "Decline", exact: true })).toBeEnabled();
  let actions = 0;
  await hm.route("**/*", (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      actions += 1;
      if (actions >= 2) return route.abort();
    }
    return route.continue();
  });
  await declineDialog.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(hm.getByTestId("send-failed")).toContainText("Tess Decline is declined. The decision message was not sent.");
  await hm.unroute("**/*");
  const openMove = hm.locator("[data-testid=move-dialog][open]");
  await openMove.getByRole("button", { name: "Retry" }).click();
  await expect(openMove).toHaveCount(0);
  await expect(hm.getByTestId("profile-outcome")).toHaveText("Declined");
  // Story 9.4: the retried decision message is held too; the tick sends it, once.
  expect(await emailsTo("tess.decline@example.org")).toHaveLength(0);
  await releaseHeldMessages(pool);
  await expect.poll(async () => (await emailsTo("tess.decline@example.org")).length).toBe(1);

  // Story 9.6 (E09-REQ-23..25): a stage names a suggested template; a move offers it filled in and sends nothing.
  await hm.goto(`${roleUrl}/setup?step=3`);
  await hm.getByLabel("Stage 2 suggested message").selectOption({ label: "Application update" });
  await hm.getByRole("button", { name: "Save stages" }).click();
  await expect(hm.getByRole("status").filter({ hasText: "Stages saved." })).toBeVisible();
  await hm.goto(roleUrl);
  await addCandidate(hm, "Gwen Greet", "gwen.greet.e2e@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
  await hm.getByTestId("move-dialog").getByRole("button", { name: "Move", exact: true }).click();
  const offer = hm.getByTestId("stage-suggestion");
  await expect(offer.getByRole("heading", { name: "Send Application update?" })).toBeVisible();
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toBeHidden();
  expect(await emailsTo("gwen.greet.e2e@example.org")).toHaveLength(0);
  expect((await pool.query(`SELECT 1 FROM message m JOIN application a ON a.id = m.application_id JOIN person p ON p.id = a.person_id WHERE p.email = 'gwen.greet.e2e@example.org'`)).rowCount).toBe(0);

  // The same offer opens the message filled in; still nothing is sent until a person presses Send.
  await hm.goto(roleUrl);
  await addCandidate(hm, "Hal Hello", "hal.hello.e2e@example.org");
  await hm.getByRole("button", { name: "Move ▾" }).click();
  await hm.getByRole("menuitem", { name: "Interview", exact: true }).click();
  await hm.getByTestId("move-dialog").getByRole("button", { name: "Move", exact: true }).click();
  await hm.getByTestId("stage-suggestion").getByRole("button", { name: "Open Application update" }).click();
  const filled = hm.getByTestId("send-message-dialog");
  await expect(filled.getByLabel("Template")).toHaveValue(/.+/);
  await expect(filled.getByLabel("Subject")).toHaveValue(`Your application for ${ROLE}`);
  await expect(filled.getByLabel("Message")).toHaveValue(/^Hi Hal,/);
  await filled.getByRole("button", { name: "Cancel" }).click();
  expect(await emailsTo("hal.hello.e2e@example.org")).toHaveLength(0);

  await pool.end();
}
