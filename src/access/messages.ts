import { recordAuditEvent } from "@/src/core/audit";
import { fieldErrors } from "@/src/core/errors";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import {
  createMessageTx,
  deliverMessage,
  draftMessageTx,
  listMessagesTx,
  listTemplatesTx,
  messageIdSchema,
  messageSchema,
  prepareRetryTx,
  settleMessageTx,
  systemMessageSchema,
  type MessageDraft,
  type MessageItem,
  type OutgoingMessage,
  type RetryPrepared,
  type SettledMessage,
  type TemplateOption,
} from "@/src/comms/messages";
import type { MessageStatus } from "@/src/comms/model";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { AccessRefusedError, assertAccess, recordSystemEvent, withAccess, type Actor, type SystemActor, type Tx } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Messages through the data access layer (E05-REQ-01..17, 40, AD-4, AD-25).
 * Drafting, sending and retrying need `message.send` (hiring manager, admin);
 * listing needs `candidate.view` (interviewers too, D7). Audit details hold
 * only ids, enum values and counts: never addresses, subjects or bodies.
 */

export type { MessageDraft, MessageItem, TemplateOption };

export const MESSAGE_NOT_FOUND = "This message isn't available. Reload the page.";

export type MessageSent = { messageId: string; status: MessageStatus };

/**
 * The active templates for the Send message dialog. Templates are church
 * content, not applicant data: the permission is checked (a refusal is
 * recorded) and the read records no event.
 */
export async function listMessageTemplates(actor: Actor | null): Promise<TemplateOption[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction((tx) => listTemplatesTx(tx));
}

/**
 * E05-REQ-13: the application's messages, newest first. Like documents, the
 * read records no event of its own (`application.viewed` covers the profile).
 */
export async function listMessages(actor: Actor | null, applicationId: string): Promise<MessageItem[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => listMessagesTx(tx, applicationId));
}

/**
 * E05-REQ-02, AD-26: the chosen template filled in with the server's data.
 * Event `message.drafted` on the application, with the template id and kind.
 */
export async function draftMessage(actor: Actor | null, applicationId: string, templateId: string): Promise<ActionResult<MessageDraft>> {
  const refused = await permissionFirst<MessageDraft>(actor, "message.send", "message.drafted", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const draft = await withAccess<MessageDraft | null>(
      actor,
      {
        permission: "message.send",
        action: "message.drafted",
        record: { type: "application", id: applicationId },
        details: (d) => ({ roleId: d.roleId, templateId: d.templateId, kind: d.kind }),
      },
      (tx, a) => draftMessageTx(tx, applicationId, templateId, a.userId),
    );
    return draft ? ok(draft) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** AD-25 steps 2 and 3: sends outside any transaction, then settles in its own transaction. */
async function deliverAndSettle(
  message: OutgoingMessage,
  record: (tx: Tx, settled: SettledMessage) => Promise<void>,
  historyActorUserId: string | null,
): Promise<MessageSent> {
  const delivery = await deliverMessage(message);
  try {
    const settled = await getDb().transaction(async (tx) => {
      const result = await settleMessageTx(tx, message.messageId, historyActorUserId, delivery);
      if (result) await record(tx, result);
      return result;
    });
    // Null: another attempt settled it first; report what was delivered here.
    return { messageId: message.messageId, status: settled?.status ?? (delivery.ok ? "sent" : "failed") };
  } catch (error) {
    // The send happened (or failed) but could not be recorded: it stays Sending and can be
    // retried after 10 minutes; the idempotency key keeps a delivered message from going twice.
    console.error("message.settle_failed", { messageId: message.messageId, ...errorFields(error) });
    return { messageId: message.messageId, status: "sending" };
  }
}

function settledDetails(s: SettledMessage) {
  return { applicationId: s.applicationId, kind: s.kind, status: s.status, attempts: s.attempts, ...(s.failure ? { failure: s.failure } : {}) };
}

/**
 * Step 3's event, as the user who sent: `message.delivered` or `message.failed`.
 * Not permission-gated (AD-25): it settles a send the user was allowed to start,
 * so a demotion between the steps never leaves a delivered message Sending.
 */
function settledByUser(userId: string) {
  return async (tx: Tx, s: SettledMessage) => {
    await recordAuditEvent(tx, {
      actorUserId: userId,
      action: s.status === "sent" ? "message.delivered" : "message.failed",
      outcome: "allowed",
      recordType: "message",
      recordId: s.messageId,
      details: settledDetails(s),
    });
  };
}

/**
 * E05-REQ-01..11, INV-8, AD-25: records the message (event `message.created`),
 * sends it, then settles it Sent or Failed. A failed send still returns ok,
 * with status `failed`; the card offers Try again.
 */
export async function sendMessage(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.created", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let senderId = "";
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
          status: "sending",
          attempts: m.attempts,
        }),
      },
      (tx, a) => {
        senderId = a.userId;
        return createMessageTx(tx, applicationId, { userId: a.userId }, parsed.data);
      },
    );
    if (!created) return fail("not_found", APPLICATION_NOT_FOUND);
    return ok(await deliverAndSettle(created, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E05-REQ-12, AD-25: sends a Failed (or 10-minute-old Sending) message again:
 * same row, same text and address, `attempts + 1`, same idempotency key.
 * Event `message.retried`, then it settles like a send.
 */
export async function retryMessage(actor: Actor | null, messageId: string): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.retried", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let senderId = "";
    const prepared = await withAccess<RetryPrepared | null>(
      actor,
      {
        permission: "message.send",
        action: "message.retried",
        record: { type: "message", id: messageId },
        details: (m) => ({ applicationId: m.applicationId, roleId: m.roleId, kind: m.kind, fromStatus: m.fromStatus, attempts: m.attempts }),
      },
      (tx, a) => {
        senderId = a.userId;
        return prepareRetryTx(tx, messageId);
      },
    );
    if (!prepared) return fail("not_found", MESSAGE_NOT_FOUND);
    return ok(await deliverAndSettle(prepared, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * The system send offered to E04 (arch-epic "Contract offered to E04"): its
 * automatic acknowledgment goes through the same record / send / settle steps,
 * with no sender (`sent_by` null), Reply-To optional, history actor null, and
 * events `message.created` then `message.delivered` / `message.failed`
 * written by `recordSystemEvent` (`details.actor: "system"`). Only the
 * `acknowledgment` system actor may call it.
 */
export async function sendSystemMessage(actor: SystemActor, input: unknown): Promise<ActionResult<MessageSent>> {
  if (actor?.kind !== "system" || actor.job !== "acknowledgment") {
    throw new AccessRefusedError("message.send", "message.created");
  }
  const parsed = systemMessageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the message.", fieldErrors(parsed.error));
  const { applicationId, replyTo, ...content } = parsed.data;
  try {
    const created = await getDb().transaction(async (tx) => {
      const message = await createMessageTx(tx, applicationId, { system: true, replyTo }, { ...content, templateId: null });
      if (!message) return null;
      await recordSystemEvent(tx, actor, {
        action: "message.created",
        record: { type: "message", id: message.messageId },
        details: { applicationId: message.applicationId, roleId: message.roleId, kind: message.kind, status: "sending", attempts: message.attempts },
      });
      return message;
    });
    if (!created) return fail("not_found", APPLICATION_NOT_FOUND);
    const sent = await deliverAndSettle(
      created,
      (tx, s) =>
        recordSystemEvent(tx, actor, {
          action: s.status === "sent" ? "message.delivered" : "message.failed",
          record: { type: "message", id: s.messageId },
          details: settledDetails(s),
        }),
      null,
    );
    return ok(sent);
  } catch (error) {
    return hiringResult(error);
  }
}
