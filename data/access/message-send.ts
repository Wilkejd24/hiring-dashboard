// Sends a message to a candidate, and sends a failed one again.

import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { createMessageTx, type AlreadyRecorded, type OutgoingMessage } from "@/data/comms/messages/create";
import { MESSAGE_NOT_FOUND } from "@/data/comms/messages/refusals";
import { messageIdSchema, messageSchema } from "@/data/comms/messages/input";
import { prepareRetryTx, type RetryPrepared } from "@/data/comms/messages/retry";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { type MessageSent, deliverAndSettle, settledByUser } from "./message-delivery";

/**
 * E05-REQ-01..11, INV-8, AD-25: records the message (event `message.created`),
 * sends it, then settles it Sent or Failed. A failed send still returns ok,
 * with status `failed`; the card offers Try again. The same `messageId` sent
 * again returns that message's status and records and sends nothing.
 */
export async function sendMessage(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.created", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let senderId = "";
    let already: AlreadyRecorded | null = null;
    const created = await withAccess<OutgoingMessage | null>(
      actor,
      {
        permission: "message.send",
        action: "message.created",
        record: { type: "message", id: (m) => m.messageId },
        details: (m) => ({
          applicationId: m.applicationId,
          roleId: m.roleId,
          templateId: m.templateId,
          kind: m.kind,
          status: m.sendAfter ? "scheduled" : "sending",
          attempts: m.attempts,
          ...(m.files ? { attachments: m.files } : {}),
          ...(m.scheduledFor ? { later: true } : {}),
        }),
      },
      async (tx, a) => {
        senderId = a.userId;
        // Story 6.11: no messages to an archived candidate.
        await assertNotArchivedTx(tx, applicationId);
        const result = await createMessageTx(tx, applicationId, { userId: a.userId }, parsed.data);
        if (result && "alreadyRecorded" in result) {
          // The same dialog's Send again: nothing new to record or send.
          already = result;
          return null;
        }
        return result;
      },
    );
    if (already) {
      const { messageId, status } = already as AlreadyRecorded;
      return ok({ messageId, status });
    }
    if (!created) return fail("not_found", APPLICATION_NOT_FOUND);
    // E09-REQ-11: held as Scheduled; nothing goes to the email service until the hold ends (or Send now).
    if (created.sendAfter) return ok({ messageId: created.messageId, status: "scheduled", sendAfter: created.sendAfter });
    return ok(await deliverAndSettle(created, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E05-REQ-12, AD-25: sends a Failed (or Sending 10 minutes to under 23 hours)
 * message again: same row, same text and address, `attempts + 1`, same
 * idempotency key (a new one after `refused`). Event `message.retried`, then
 * it settles like a send. A message Sending 23 hours or more is refused: it
 * goes again only through `resendMessage` (story 6.10).
 */
export async function retryMessage(actor: Actor | null, messageId: string): Promise<ActionResult<MessageSent>> {
  return sendAgain(actor, messageId, false);
}

export const RESEND_CONFIRM_REQUIRED = "Confirm you've checked the candidate didn't receive it.";

/**
 * Story 6.10: sends again a message stuck Sending 23 hours or more since its
 * last attempt, once the sender confirms the candidate didn't receive it
 * (`confirmed` must be `true`). The email service may have forgotten the old
 * idempotency key, so this attempt has a new one (`<id>/<attempts>`). Event
 * `message.retried` with `confirmedUnreceived: true`, then it settles like a
 * send. Any other message is refused (`invalid_input`), nothing sent.
 */
export async function resendMessage(actor: Actor | null, messageId: string, confirmed: unknown): Promise<ActionResult<MessageSent>> {
  return sendAgain(actor, messageId, confirmed === true ? true : "unconfirmed");
}

async function sendAgain(actor: Actor | null, messageId: string, confirmed: boolean | "unconfirmed"): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.retried", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  if (confirmed === "unconfirmed") return fail("invalid_input", RESEND_CONFIRM_REQUIRED, { confirmed: RESEND_CONFIRM_REQUIRED });
  try {
    let senderId = "";
    const prepared = await withAccess<RetryPrepared | null>(
      actor,
      {
        permission: "message.send",
        action: "message.retried",
        record: { type: "message", id: messageId },
        details: (m) => ({
          applicationId: m.applicationId,
          roleId: m.roleId,
          kind: m.kind,
          fromStatus: m.fromStatus,
          attempts: m.attempts,
          ...(m.confirmedUnreceived ? { confirmedUnreceived: true } : {}),
        }),
      },
      async (tx, a) => {
        senderId = a.userId;
        const prepared = await prepareRetryTx(tx, messageId, new Date(), { confirmedUnreceived: confirmed });
        // Story 6.11: no messages to an archived candidate (rolls the retry back).
        if (prepared) await assertNotArchivedTx(tx, prepared.applicationId);
        return prepared;
      },
    );
    if (!prepared) return fail("not_found", MESSAGE_NOT_FOUND);
    return ok(await deliverAndSettle(prepared, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}
