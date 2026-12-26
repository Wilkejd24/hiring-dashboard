import { v7 as uuidv7 } from "uuid";
import { recordAuditEvent } from "@/src/core/audit";
import { fieldErrors, isUniqueViolation } from "@/src/core/errors";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import {
  batchRoleTx,
  cancelBatchTx,
  cancelHeldTx,
  rescheduleTx,
  sendNowTx,
  type Rescheduled,
} from "@/src/comms/messages/held-actions";
import {
  claimDueMessagesTx,
  type HeldCancelled,
  type HeldBack,
  type ReleasedMessage,
} from "@/src/comms/messages/release";
import { createMessageTx, type AlreadyRecorded, type OutgoingMessage } from "@/src/comms/messages/create";
import {
  CANCELLED_MESSAGE,
  ALREADY_SENT_MESSAGE,
  HELD_CHANGED_MESSAGE,
  MESSAGE_NOT_FOUND,
  SENDING_NOW_MESSAGE,
  TEMPLATE_NOT_FOUND,
} from "@/src/comms/messages/refusals";
import { deliverMessage, settleMessageTx, type SettledMessage } from "@/src/comms/messages/send-and-settle";
import {
  draftMessageTx,
  listTemplatesTx,
  type MessageDraft,
  type TemplateOption,
} from "@/src/comms/messages/templates";
import { listMessagesTx, type MessageItem } from "@/src/comms/messages/list";
import { messageIdSchema, messageSchema } from "@/src/comms/messages/input";
import { prepareRetryTx, type RetryPrepared } from "@/src/comms/messages/retry";
import { messageHeldText, type MessageStatus } from "@/src/comms/model";
import { attachableFilesTx, type AttachableFile } from "@/src/comms/attachments";
import { signalHeldMessage } from "@/src/platform/release-signal";
import { openRepliesTx, type ReplyItem } from "@/src/comms/inbound";
import {
  createTemplateTx,
  DUPLICATE_TEMPLATE_NAME,
  activeWelcomeReminderTemplateTx,
  activeWelcomeTemplateTx,
  ensureWelcomeTemplateTx,
  welcomeTemplateProblem,
  listAllTemplatesTx,
  setTemplateRetiredTx,
  templateIdSchema,
  templateSchema,
  TEMPLATE_CHANGED,
  TEMPLATE_GONE,
  updateTemplateTx,
  type TemplateChange,
  type TemplateItem,
} from "@/src/comms/templates";
import {
  CONTACT_NOT_FOUND,
  contactCorrectionSchema,
  contactIdSchema,
  contactSchema,
  correctContactTx,
  lastContactByApplicationTx,
  listContactsTx,
  logContactTx,
  type ContactCorrected,
  type ContactItem,
  type ContactLogged,
  type LastContact,
} from "@/src/comms/contacts";
import { isToldTx } from "@/src/comms/told";
import { can } from "@/src/identity/permissions";
import { getActorStateTx } from "@/src/identity/users";
import {
  BATCH_TOO_BIG,
  checkDecisionTx,
  decisionBatchContextTx,
  decisionBatchSchema,
  isEndedRole,
  messageOwnerTx,
  needsDecisionTx,
  ROLE_NOT_ENDED,
  type DecisionBatchContext,
  type DecisionRecipient,
} from "@/src/comms/decisions";
import { fillInValues, fillTemplate, unknownFillIns } from "@/src/comms/fill-ins";
import type { DecidedOutcome } from "@/src/comms/model";
import { HiringInputError } from "@/src/hiring/errors";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { roleIdSchema } from "@/src/hiring/roles";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { AccessRefusedError, assertAccess, COMMS_ACTOR, recordSystemEvent, withAccess, type Actor, type Tx } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Messages through the data access layer (E05-REQ-01..17, 40, AD-4, AD-25).
 * Drafting, sending and retrying need `message.send` (hiring manager, admin);
 * listing needs `candidate.view` (interviewers too, D7). Audit details hold
 * only ids, enum values and counts: never addresses, subjects or bodies.
 */

export type { AttachableFile, ContactItem, LastContact, MessageDraft, MessageItem, ReplyItem, TemplateItem, TemplateOption };
export { DUPLICATE_TEMPLATE_NAME, TEMPLATE_CHANGED, TEMPLATE_GONE };

/**
 * E04's system send (arch-epic "Contract offered to E04"): runs in the
 * caller's transaction with the `comms` system actor (`COMMS_ACTOR` in
 * `./index`); call the returned `send()` after commit. See `src/comms/messages/`.
 */
export { MESSAGE_NOT_FOUND } from "@/src/comms/messages/refusals";
export {
  queueSystemMessageTx,
  PERSONAL_LINK,
  SystemMessageInputError,
  type QueuedSystemMessage,
  type SystemMessageInput,
} from "@/src/comms/messages/system-send";


/** `sendAfter`: story 9.4 (E09-REQ-11), when a Scheduled message goes out; null for every other status. */
export type MessageSent = { messageId: string; status: MessageStatus; sendAfter?: Date | null };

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
 * Epic 16, story 3: the candidate's emailed replies, newest first, for whoever may view the candidate. `open` marks
 * them read, which clears "New reply" from Needs you: pass it only when they are on the screen.
 */
export async function listReplies(actor: Actor | null, applicationId: string, open: boolean): Promise<ReplyItem[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return getDb().transaction((tx) => openRepliesTx(tx, applicationId, open));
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
export async function deliverAndSettle(
  message: OutgoingMessage,
  record: (tx: Tx, settled: SettledMessage) => Promise<void>,
  historyActorUserId: string | null,
): Promise<MessageSent> {
  const delivery = await deliverMessage(message);
  try {
    const settled = await getDb().transaction(async (tx) => {
      const result = await settleMessageTx(tx, message, historyActorUserId, delivery);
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
 * Epic 16, story 9: the files a message to this candidate may carry: the application's documents and the company
 * files. Needs `message.send`; no event of its own (`application.viewed` covers the profile).
 */
export async function listAttachableFiles(actor: Actor | null, applicationId: string): Promise<AttachableFile[]> {
  await assertAccess(actor, { permission: "message.send", action: "message.drafted", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return getDb().transaction((tx) => attachableFilesTx(tx, applicationId));
}

/**
 * Epic 16, story 9: a new time for a message set to send later (also how a held one is released once its reason has
 * gone). Event `message.rescheduled`.
 */
export async function rescheduleMessage(actor: Actor | null, messageId: string, when: unknown, now: Date = new Date()): Promise<ActionResult<{ messageId: string; sendAfter: Date }>> {
  type Result = { messageId: string; sendAfter: Date };
  const refused = await permissionFirst<Result>(actor, "message.send", "message.rescheduled", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  const parsed = messageSchema.shape.sendLater.safeParse(when);
  if (!parsed.success || !parsed.data) return fail("invalid_input", "Choose a day and time.", { sendLater: "Choose a day and time." });
  const time = parsed.data;
  try {
    let gone: MessageStatus | null = null;
    const changed = await withAccess<Rescheduled | null>(
      actor,
      {
        permission: "message.send",
        action: "message.rescheduled",
        record: { type: "message", id: messageId },
        details: (m) => ({ applicationId: m.applicationId, roleId: m.roleId, kind: m.kind }),
      },
      async (tx) => {
        const result = await rescheduleTx(tx, messageId, time, now);
        if (result && "gone" in result) {
          gone = result.gone;
          return null;
        }
        if (result) await assertNotArchivedTx(tx, result.applicationId);
        return result;
      },
    );
    if (changed) return ok({ messageId, sendAfter: changed.sendAfter });
    return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone));
  } catch (error) {
    return hiringResult(error);
  }
}

/** E09-REQ-12: what a Cancel or Send now says when the message is no longer Scheduled. */
function notScheduledMessage(status: MessageStatus | null): string {
  if (status === "cancelled") return CANCELLED_MESSAGE;
  if (status === "sent") return ALREADY_SENT_MESSAGE;
  if (status === "sending") return SENDING_NOW_MESSAGE;
  return MESSAGE_NOT_FOUND;
}

const cancelledDetails = (c: HeldCancelled) => ({ applicationId: c.applicationId, roleId: c.roleId, kind: c.kind, reason: c.reason });
const heldDetails = (h: HeldBack) => ({ applicationId: h.applicationId, roleId: h.roleId, kind: h.kind, reason: h.reason });

/**
 * E09-REQ-12, 16: cancels a Scheduled message: it becomes Cancelled and is never sent. The sender or any
 * user with `message.send` may. A message that is no longer Scheduled is refused with what became of it
 * ("This message was already sent."), nothing changed. Event `message.cancelled` (ids, kind and reason).
 */
export async function cancelMessage(actor: Actor | null, messageId: string): Promise<ActionResult<{ messageId: string }>> {
  const refused = await permissionFirst<{ messageId: string }>(actor, "message.send", "message.cancelled", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let gone: MessageStatus | null | undefined;
    const cancelled = await withAccess<HeldCancelled | null>(
      actor,
      { permission: "message.send", action: "message.cancelled", record: { type: "message", id: messageId }, details: cancelledDetails },
      async (tx, a) => {
        const result = await cancelHeldTx(tx, messageId, a.userId);
        if (result?.kind === "cancelled") return result.cancelled;
        gone = result?.status ?? null;
        return null;
      },
    );
    if (cancelled) return ok({ messageId });
    return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone ?? null));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E09-REQ-13: sends a Scheduled message at once, through the same record, send and settle path as the tick
 * (the first of Send now, Cancel and the tick wins). A message whose candidate was archived or whose decision
 * changed during the hold is Cancelled instead (refused, with the reason). Event `message.sent_now`.
 */
export async function sendMessageNow(actor: Actor | null, messageId: string): Promise<ActionResult<MessageSent>> {
  const refused = await permissionFirst<MessageSent>(actor, "message.send", "message.sent_now", { type: "message", id: messageId });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(messageId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let senderId = "";
    let gone: MessageStatus | null | undefined;
    let blocked: string | null = null;
    const released = await withAccess<ReleasedMessage | null>(
      actor,
      {
        permission: "message.send",
        action: "message.sent_now",
        record: { type: "message", id: messageId },
        details: (m) => ({ applicationId: m.applicationId, roleId: m.roleId, kind: m.kind, attempts: m.attempts }),
      },
      async (tx, a) => {
        senderId = a.userId;
        const result = await sendNowTx(tx, messageId);
        if (result?.kind === "released") return result.message;
        if (result?.kind === "cancelled") {
          blocked = HELD_CHANGED_MESSAGE;
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "message.cancelled",
            outcome: "allowed",
            recordType: "message",
            recordId: messageId,
            details: cancelledDetails(result.cancelled),
          });
          return null;
        }
        if (result?.kind === "held") {
          blocked = messageHeldText(result.held.reason);
          await recordAuditEvent(tx, {
            actorUserId: a.userId,
            action: "message.held",
            outcome: "allowed",
            recordType: "message",
            recordId: messageId,
            details: heldDetails(result.held),
          });
          return null;
        }
        gone = result?.kind === "gone" ? result.status : null;
        return null;
      },
    );
    if (blocked) return fail("invalid_input", blocked);
    if (!released) return fail(gone ? "invalid_input" : "not_found", notScheduledMessage(gone ?? null));
    return ok(await deliverAndSettle(released, settledByUser(senderId), senderId));
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E09-REQ-16: Cancel all for a decision batch: every message of the batch that is still Scheduled becomes
 * Cancelled; one already sent stays sent. Event `message.batch_cancelled` on the role, with counts only.
 */
export async function cancelDecisionBatch(actor: Actor | null, batchId: string): Promise<ActionResult<{ cancelled: number; remaining: number }>> {
  const refused = await permissionFirst<{ cancelled: number; remaining: number }>(actor, "message.send", "message.batch_cancelled", { type: "role" });
  if (refused) return refused;
  if (!messageIdSchema.safeParse(batchId).success) return fail("not_found", MESSAGE_NOT_FOUND);
  try {
    let roleId = "";
    const result = await withAccess<{ cancelled: HeldCancelled[]; remaining: number } | null>(
      actor,
      {
        permission: "message.send",
        action: "message.batch_cancelled",
        record: { type: "role", id: () => roleId },
        details: (r) => ({ roleId, batchId, cancelled: r.cancelled.length, remaining: r.remaining }),
      },
      async (tx, a) => {
        roleId = (await batchRoleTx(tx, batchId)) ?? "";
        if (!roleId) return null;
        const result = await cancelBatchTx(tx, batchId, a.userId);
        // One event per message, as a single Cancel writes.
        for (const c of result?.cancelled ?? []) {
          await recordAuditEvent(tx, { actorUserId: a.userId, action: "message.cancelled", outcome: "allowed", recordType: "message", recordId: c.messageId, details: { ...cancelledDetails(c), batchId } });
        }
        return result;
      },
    );
    if (!result) return fail("not_found", MESSAGE_NOT_FOUND);
    return ok({ cancelled: result.cancelled.length, remaining: result.remaining });
  } catch (error) {
    return hiringResult(error);
  }
}

/** The result of one tick of the release job: counts only (E09-REQ-26). */
export type MessageReleaseRun = { released: number; failed: number; cancelled: number };

/** At most this many held messages go out in one tick (about 8 seconds of pacing); the rest wait for the next one, a minute later. */
export const RELEASE_LIMIT = 15;

/**
 * E09-REQ-11, 17 (AD-E9-1..3): the one-minute tick. Claims the messages whose hold ended (Scheduled to
 * Sending in one transaction, each at most once however many ticks overlap), then delivers and settles each
 * outside any transaction, 500 ms apart like the batch. A message whose candidate was archived, or whose
 * decision changed, during the hold is Cancelled instead. Events: `message.delivered` or `message.failed` as the
 * sender (with `released: true`), `message.cancelled`, and one `message_release.run` with counts when anything
 * happened. A failure on one message never stops the rest.
 */
export async function runMessageRelease(
  now: Date = new Date(),
  options: { intervalMs?: number; limit?: number } = {},
): Promise<MessageReleaseRun> {
  const intervalMs = options.intervalMs ?? DECISION_SEND_INTERVAL_MS;
  const run: MessageReleaseRun = { released: 0, failed: 0, cancelled: 0 };
  const claimed = await getDb().transaction(async (tx) => {
    const outcome = await claimDueMessagesTx(tx, now, options.limit ?? RELEASE_LIMIT);
    for (const c of outcome.cancelled) {
      await recordSystemEvent(tx, COMMS_ACTOR, { action: "message.cancelled", record: { type: "message", id: c.messageId }, details: cancelledDetails(c) });
    }
    for (const h of outcome.held) {
      await recordSystemEvent(tx, COMMS_ACTOR, { action: "message.held", record: { type: "message", id: h.messageId }, details: heldDetails(h) });
    }
    return outcome;
  });
  run.cancelled = claimed.cancelled.length;
  // More may be due than one run takes (several set for the same time): have the next tick carry on.
  if (claimed.released.length + claimed.cancelled.length + claimed.held.length >= (options.limit ?? RELEASE_LIMIT)) await signalHeldMessage(now);
  let first = true;
  for (const message of claimed.released) {
    if (!first && intervalMs > 0) await sleep(intervalMs);
    first = false;
    try {
      const settle = async (tx: Tx, s: SettledMessage) => {
        await recordAuditEvent(tx, {
          actorUserId: message.sentBy,
          action: s.status === "sent" ? "message.delivered" : "message.failed",
          outcome: "allowed",
          recordType: "message",
          recordId: s.messageId,
          details: { ...settledDetails(s), released: true },
        });
      };
      const sent = await deliverAndSettle(message, settle, message.sentBy);
      if (sent.status === "sent") run.released += 1;
      else run.failed += 1;
    } catch (error) {
      run.failed += 1;
      console.error("message.release_failed", { messageId: message.messageId, ...errorFields(error) });
    }
  }
  if (run.released + run.failed + run.cancelled > 0) {
    try {
      await getDb().transaction((tx) =>
        recordSystemEvent(tx, COMMS_ACTOR, { action: "message_release.run", record: { type: "message_release", id: null }, details: { ...run } }),
      );
    } catch (error) {
      console.error("message_release.event_failed", errorFields(error));
    }
  }
  return run;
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

/*
 * Templates (story 5.2, E05-REQ-18..23, 40). Every function needs
 * `message.send` (hiring manager, admin); an interviewer's attempt is refused
 * and recorded. Events `message_template.created`, `.updated`, `.retired`,
 * `.restored` on the template, with its kind only: never its name, subject or
 * body (INV-9). Templates are never deleted.
 */

/**
 * Every template, active then retired, for the Templates page. Church
 * content, not applicant data: the permission is checked (a refusal is
 * recorded and thrown) and the read records no allowed event.
 */
export async function listAllTemplates(actor: Actor | null): Promise<TemplateItem[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction(async (tx) => {
    await ensureWelcomeTemplateTx(tx);
    return listAllTemplatesTx(tx);
  });
}

/**
 * Epic 8 cleanup: notices for Settings → Templates when the Welcome or Welcome reminder template couldn't be sent as it
 * stands (retired, no `{welcome link}`, braces that can't be filled). The daily reminder job can't tell anyone, so
 * staff see it here. Same permission as the list; ids and wording only, no event.
 */
export async function getWelcomeTemplateNotices(actor: Actor | null): Promise<string[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction(async (tx) => {
    const notices = [
      welcomeTemplateProblem("Welcome", await activeWelcomeTemplateTx(tx)),
      welcomeTemplateProblem("Welcome reminder", await activeWelcomeReminderTemplateTx(tx)),
    ];
    return notices.filter((n): n is string => n !== null);
  });
}

const templateInvalid = <T>(error: Parameters<typeof fieldErrors>[0]) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** E05-REQ-23: two saves of one name at once: the unique index refuses the second with the same answer. */
function templateResult<T>(error: unknown): ActionResult<T> {
  if (isUniqueViolation(error)) return fail("invalid_input", DUPLICATE_TEMPLATE_NAME, { name: DUPLICATE_TEMPLATE_NAME });
  return hiringResult(error);
}

/** E05-REQ-18, 21..23: adds an active template. Event `message_template.created`. */
export async function createTemplate(actor: Actor | null, input: unknown): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.created", { type: "message_template" });
  if (refused) return refused;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return templateInvalid(parsed.error);
  try {
    const created = await withAccess<TemplateItem>(
      actor,
      {
        permission: "message.send",
        action: "message_template.created",
        record: { type: "message_template", id: (t) => t.id },
        details: (t) => ({ kind: t.kind }),
      },
      (tx, a) => createTemplateTx(tx, a.userId, parsed.data),
    );
    return ok(created);
  } catch (error) {
    return templateResult(error);
  }
}

/**
 * Runs a template change; a change that alters nothing returns the template
 * with no event (`withAccess` records nothing when `run` returns null).
 */
async function changeTemplate(
  actor: Actor | null,
  id: string,
  action: string,
  run: (tx: Tx, userId: string) => Promise<TemplateChange | null>,
): Promise<ActionResult<TemplateItem>> {
  if (!templateIdSchema.safeParse(id).success) return fail("not_found", TEMPLATE_GONE);
  try {
    let unchanged: TemplateItem | null = null;
    const changed = await withAccess<TemplateItem | null>(
      actor,
      { permission: "message.send", action, record: { type: "message_template", id }, details: (t) => ({ kind: t.kind }) },
      async (tx, a) => {
        const change = await run(tx, a.userId);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.template;
          return null;
        }
        return change.template;
      },
    );
    const template = changed ?? unchanged;
    return template ? ok(template) : fail("not_found", TEMPLATE_GONE);
  } catch (error) {
    return templateResult(error);
  }
}

/**
 * E05-REQ-18, 20..23: changes name, kind, subject and body. Event
 * `message_template.updated`; the same values return ok with no event.
 * Messages already sent keep their text; the next draft uses the new text.
 * `expectedUpdatedAt` (ISO, from when the editor opened): a template changed
 * since then is refused with "This template changed since you opened it."
 * Retire and restore take it too.
 */
export async function updateTemplate(actor: Actor | null, id: string, input: unknown, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.updated", { type: "message_template", id });
  if (refused) return refused;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return templateInvalid(parsed.error);
  return changeTemplate(actor, id, "message_template.updated", (tx, userId) => updateTemplateTx(tx, id, userId, parsed.data, expectedUpdatedAt));
}

/** E05-REQ-19, 20: no longer offered when sending. Event `message_template.retired`; already retired: ok, no event. */
export async function retireTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.retired", { type: "message_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "message_template.retired", (tx, userId) => setTemplateRetiredTx(tx, id, userId, true, expectedUpdatedAt));
}

/** E05-REQ-19: offered again when sending. Event `message_template.restored`; already active: ok, no event. */
export async function restoreTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.restored", { type: "message_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "message_template.restored", (tx, userId) => setTemplateRetiredTx(tx, id, userId, false, expectedUpdatedAt));
}

/*
 * Logged contacts and the no-contact flag (story 5.3, E05-REQ-24..31, 40,
 * INV-5, AD-28). Logging needs `message.send` (hiring manager, admin); an
 * interviewer's attempt is refused and recorded. Reading needs
 * `candidate.view`. Event `contact.logged` with ids, the way and
 * `isDecision` only: never the note (INV-9).
 */

/**
 * E05-REQ-29: the application's logged contacts, newest first, its last
 * contact (E05-REQ-24..26), and whether the candidate is told for the current
 * decision (E05-REQ-42: the profile's decision prompt reads the same rule as
 * the readout and the batch). Like messages, the read records no event of its
 * own (`application.viewed` covers the profile).
 */
export async function listContacts(
  actor: Actor | null,
  applicationId: string,
  now: Date = new Date(),
): Promise<{ contacts: ContactItem[]; lastContact: LastContact | null; decisionTold: boolean }> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return { contacts: [], lastContact: null, decisionTold: false };
  return getDb().transaction(async (tx) => ({
    contacts: await listContactsTx(tx, applicationId),
    lastContact: (await lastContactByApplicationTx(tx, [applicationId], now)).get(applicationId) ?? null,
    decisionTold: await isToldTx(tx, applicationId, now),
  }));
}

/**
 * E05-REQ-28..30: logs a call, an outside email, a meeting or another
 * contact, today or earlier, optionally as the decision. It resets the
 * no-contact clock and adds a `contact_logged` history entry.
 * Event `contact.logged` on the contact.
 */
export async function logContact(actor: Actor | null, applicationId: string, input: unknown, now: Date = new Date()): Promise<ActionResult<{ contactId: string }>> {
  const refused = await permissionFirst<{ contactId: string }>(actor, "message.send", "contact.logged", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const logged = await withAccess<ContactLogged | null>(
      actor,
      {
        permission: "message.send",
        action: "contact.logged",
        record: { type: "logged_contact", id: (c) => c.contactId },
        details: (c) => ({ applicationId: c.applicationId, roleId: c.roleId, way: c.way, isDecision: c.isDecision }),
      },
      async (tx, a) => {
        // Story 6.11: an archived candidate is read only (recorded with rule `archived`).
        await assertNotArchivedTx(tx, applicationId);
        return logContactTx(tx, applicationId, a.userId, parsed.data, now);
      },
    );
    return logged ? ok({ contactId: logged.contactId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

export type ContactCorrection = { changed: boolean };

/**
 * E05-REQ-47..49 (D12, story 5.5): corrects a logged contact's date or its
 * "This was the decision" tick, with a reason of 1 to 1,000 characters. Needs
 * `message.send`, and the domain rule: only the person who logged it, or an
 * admin (read again in the transaction), may; anyone else is refused and
 * recorded with rule `not_logger`. Event `contact.corrected` on the contact
 * with ids, `isDecision` and the names of the changed fields: never the
 * reason or the note (INV-9; the reason is kept in the history). The same
 * values return ok with `changed: false` and record nothing. An archived
 * candidate's contact is refused (story 6.11, rule `archived`).
 */
export async function correctContact(actor: Actor | null, contactId: string, input: unknown, now: Date = new Date()): Promise<ActionResult<ContactCorrection>> {
  const refused = await permissionFirst<ContactCorrection>(actor, "message.send", "contact.corrected", { type: "logged_contact", id: contactId });
  if (refused) return refused;
  const parsed = contactCorrectionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!contactIdSchema.safeParse(contactId).success) return fail("not_found", CONTACT_NOT_FOUND);
  try {
    let unchanged = false;
    const corrected = await withAccess<ContactCorrected | null>(
      actor,
      {
        permission: "message.send",
        action: "contact.corrected",
        record: { type: "logged_contact", id: contactId },
        details: (c) => ({ applicationId: c.applicationId, roleId: c.roleId, changed: c.changed, isDecision: c.isDecision }),
      },
      async (tx, a) => {
        const state = await getActorStateTx(tx, a.userId);
        const result = await correctContactTx(tx, contactId, { userId: a.userId, isAdmin: can(state, "contact.correct_any") }, parsed.data, now);
        // Story 6.11: an archived candidate is read only (rolls the correction back; recorded with rule `archived`).
        if (result) await assertNotArchivedTx(tx, result.applicationId);
        if (result && result.changed.length === 0) {
          unchanged = true;
          return null;
        }
        return result;
      },
    );
    if (corrected) return ok({ changed: true });
    return unchanged ? ok({ changed: false }) : fail("not_found", CONTACT_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/*
 * Close the loop (story 5.4, E05-REQ-32..40, OKR-2). The batch screen and
 * its Send need `message.send`; an interviewer's attempt is refused and
 * recorded. Only Filled and Closed roles (D5). One batch per outcome: the
 * Declined and the Hired are told different things. Each recipient gets
 * their own message through the same record → send → settle path as a single
 * send (AD-25), with their own fill-ins and their own person's address
 * (INV-8), and its own events. The batch's event `message.batch_sent` holds
 * the role id, the outcome and counts only (INV-9).
 */

export type { DecisionRecipient };
export { BATCH_TOO_BIG, ROLE_NOT_ENDED };

/** E07-REQ-87: Open and On hold roles. */
const isLiveRole = (status: string) => status === "open" || status === "on_hold";

export type DecisionBatchScreen = DecisionBatchContext & { recipients: DecisionRecipient[] };

/**
 * E05-REQ-34, 35, 39: the role, its active decision templates and every
 * application that still needs a decision message. Null when the role is
 * unknown; "not_ended" (no event) when it isn't Filled or Closed and (for an Open or On hold role) nobody needs a decision message. Event
 * `message.batch_opened` on the role, with the count.
 */
export async function listDecisionRecipients(actor: Actor | null, roleId: string, now: Date = new Date()): Promise<DecisionBatchScreen | "not_ended" | null> {
  await assertAccess(actor, { permission: "message.send", action: "message.batch_opened", record: { type: "role", id: roleId } });
  if (!roleIdSchema.safeParse(roleId).success) return null;
  let notEnded = false;
  const screen = await withAccess<DecisionBatchScreen | null>(
    actor,
    {
      permission: "message.send",
      action: "message.batch_opened",
      record: { type: "role", id: roleId },
      details: (r) => ({ count: r.recipients.length }),
    },
    async (tx, a) => {
      const context = await decisionBatchContextTx(tx, roleId, a.userId);
      if (!context) return null;
      const recipients = await needsDecisionTx(tx, roleId, now);
      // E07-REQ-87: an Open or On hold role opens the batch too, whenever anyone needs a decision message.
      if (!isEndedRole(context.role.status) && !(isLiveRole(context.role.status) && recipients.length > 0)) {
        notEnded = true;
        return null;
      }
      return { ...context, recipients };
    },
  );
  return notEnded ? "not_ended" : screen;
}

/**
 * E05-REQ-37: one recipient's result. `sent`, `failed` (Try again on the
 * profile) or `sending` (not confirmed); otherwise skipped, with the cause
 * (`unconfirmed`: an earlier decision message may have reached them, E05-REQ-44).
 * `id_mismatch`: the screen's message id was recorded for another application.
 */
export type DecisionResultKind =
  | "sent"
  | "failed"
  | "sending"
  | "scheduled"
  | "cancelled"
  | "no_email"
  | "already_told"
  | "in_progress"
  | "unconfirmed"
  | "not_in_role"
  | "not_decided"
  | "id_mismatch"
  | "invalid"
  | "error"
  | "stopped";

/** `repeated`: this screen already sent it (a second Send); the status is that message's, and nothing new was sent. */
export type DecisionResult = { applicationId: string; result: DecisionResultKind; messageId?: string; message?: string; repeated?: boolean; sendAfter?: Date; batchId?: string };

/**
 * `batchIds`: story 9.4 (E09-REQ-16), the ids Cancel all takes for this screen's still-held messages: this send's own,
 * and those of a send from this screen that was repeated (a second tab, a lost answer).
 */
export type DecisionBatchResult = { results: DecisionResult[]; batchIds: string[] };

/** The email service allows about 2 requests a second: each send starts at least this long after the previous one started. */
export const DECISION_SEND_INTERVAL_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Shared = {
  roleId: string;
  roleTitle: string;
  senderName: string;
  outcome: DecidedOutcome;
  templateId: string | null;
  subject: string;
  body: string;
  batchId: string;
};

/** One recipient of a batch: checked and recorded under its application's lock, then sent and settled (AD-25). */
async function sendOneDecision(
  actor: Actor | null,
  shared: Shared,
  r: { applicationId: string; messageId: string },
  now: () => Date,
  beforeSend: () => Promise<void>,
): Promise<DecisionResult> {
  let skipped: DecisionResult | null = null;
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
        status: m.sendAfter ? "scheduled" : "sending",
        attempts: m.attempts,
      }),
    },
    async (tx, a) => {
      senderId = a.userId;
      const skip = (result: DecisionResultKind, extra: Partial<DecisionResult> = {}) => {
        skipped = { applicationId: r.applicationId, result, ...extra };
        return null;
      };
      // The same screen's Send again: report that message, send nothing.
      const existing = await messageOwnerTx(tx, r.messageId);
      if (existing) {
        if (existing.applicationId !== r.applicationId) return skip("id_mismatch");
        return skip(existing.status, { messageId: r.messageId, repeated: true, ...(existing.batchId ? { batchId: existing.batchId } : {}), ...(existing.sendAfter ? { sendAfter: existing.sendAfter } : {}) });
      }
      const check = await checkDecisionTx(tx, shared.roleId, r.applicationId, shared.outcome, now());
      if (!check.needs) return skip(check.reason === "sending" ? "in_progress" : check.reason);
      if (!check.email) return skip("no_email");
      const values = fillInValues({ personName: check.personName, roleTitle: shared.roleTitle, senderName: shared.senderName });
      const parsed = messageSchema.safeParse({
        messageId: r.messageId,
        templateId: shared.templateId,
        kind: "decision",
        subject: fillTemplate(shared.subject, values),
        body: fillTemplate(shared.body, values),
      });
      if (!parsed.success) return skip("invalid", { message: parsed.error.issues[0]?.message });
      const result = await createMessageTx(tx, r.applicationId, { userId: a.userId }, parsed.data, { batchId: shared.batchId });
      if (!result) return skip("not_in_role");
      if ("alreadyRecorded" in result) return skip(result.status, { messageId: r.messageId, repeated: true });
      return result;
    },
  );
  if (skipped) return skipped;
  if (!created) return { applicationId: r.applicationId, result: "not_in_role" };
  // E09-REQ-16: held like a single send; the tick sends it, or Cancel all stops it.
  if (created.sendAfter) return { applicationId: r.applicationId, result: "scheduled", messageId: created.messageId, sendAfter: created.sendAfter };
  // Recorded as Sending: from here on the result is never "not sent".
  try {
    await beforeSend();
    const sent = await deliverAndSettle(created, settledByUser(senderId), senderId);
    return { applicationId: r.applicationId, result: sent.status, messageId: sent.messageId };
  } catch (error) {
    console.error("message.batch_send_failed", { messageId: created.messageId, ...errorFields(error) });
    return { applicationId: r.applicationId, result: "sending", messageId: created.messageId };
  }
}

/**
 * E05-REQ-34..39: sends one decision message to each ticked recipient with the
 * batch's outcome, one after another (each send starts at least 500 ms after
 * the previous one started), each filled in for that recipient. Refused
 * before any send: a role that isn't Filled or Closed, an unknown `{…}` left
 * in the shared subject or body, more than 100 recipients, a template that
 * isn't an active decision template. Per recipient, one failure never stops
 * the rest; a recipient told (or being sent a decision) since the screen
 * loaded, one with an unconfirmed decision message (E05-REQ-44), or one whose
 * outcome is not the batch's, is skipped. Event
 * `message.batch_sent` on the role, with counts (repeats of this screen's
 * earlier Send are not counted).
 */
export async function sendDecisionBatch(
  actor: Actor | null,
  roleId: string,
  input: unknown,
  options: { intervalMs?: number; now?: () => Date } = {},
): Promise<ActionResult<DecisionBatchResult>> {
  const intervalMs = options.intervalMs ?? DECISION_SEND_INTERVAL_MS;
  const now = options.now ?? (() => new Date());
  const refused = await permissionFirst<DecisionBatchResult>(actor, "message.send", "message.batch_sent", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = decisionBatchSchema.safeParse(input);
  if (!parsed.success) {
    const fields = fieldErrors(parsed.error);
    return fail("invalid_input", fields.recipients ?? fields.outcome ?? "Check the highlighted fields.", fields);
  }
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  const { outcome, templateId, subject, body, recipients } = parsed.data;
  for (const [field, text] of [["subject", subject], ["body", body]] as const) {
    const unknown = unknownFillIns(text);
    if (unknown.length > 0) {
      const message = `Replace ${unknown.join(", ")} before sending.`;
      return fail("invalid_input", message, { [field]: message });
    }
  }
  let userId = "";
  let loaded: DecisionBatchContext | null = null;
  try {
    await withAccess<null>(
      actor,
      // Read only (run returns null, so no event): the batch's event is written at the end, with the counts.
      { permission: "message.send", action: "message.batch_sent", record: { type: "role", id: roleId } },
      async (tx, a) => {
        userId = a.userId;
        const c = await decisionBatchContextTx(tx, roleId, a.userId);
        if (c && !isEndedRole(c.role.status) && !isLiveRole(c.role.status)) throw new HiringInputError("invalid_input", ROLE_NOT_ENDED);
        if (c && templateId && !c.templates.some((t) => t.id === templateId)) throw new HiringInputError("not_found", TEMPLATE_NOT_FOUND);
        loaded = c;
        return null;
      },
    );
  } catch (error) {
    return hiringResult(error);
  }
  const context = loaded as DecisionBatchContext | null;
  if (!context) return fail("not_found", ROLE_NOT_FOUND);

  const batchId = uuidv7();
  const shared: Shared = { roleId, roleTitle: context.role.title, senderName: context.senderName, outcome, templateId, subject, body, batchId };
  const results: DecisionResult[] = [];
  let stopped = false;
  let lastSendStart: number | null = null;
  // The pace: wait until `intervalMs` after the previous send started.
  const beforeSend = async () => {
    if (lastSendStart !== null && intervalMs > 0) {
      const wait = lastSendStart + intervalMs - Date.now();
      if (wait > 0) await sleep(wait);
    }
    lastSendStart = Date.now();
  };
  for (const r of recipients) {
    if (stopped) {
      results.push({ applicationId: r.applicationId, result: "stopped" });
      continue;
    }
    try {
      results.push(await sendOneDecision(actor, shared, r, now, beforeSend));
    } catch (error) {
      if (error instanceof AccessRefusedError) {
        // The sender lost `message.send` during the batch (the refusal is recorded): send nothing more.
        stopped = true;
        results.push({ applicationId: r.applicationId, result: "stopped" });
      } else if (error instanceof HiringInputError) {
        results.push({ applicationId: r.applicationId, result: "invalid", message: error.message });
      } else {
        console.error("message.batch_recipient_failed", { roleId, applicationId: r.applicationId, ...errorFields(error) });
        results.push({ applicationId: r.applicationId, result: "error" });
      }
    }
  }

  const fresh = results.filter((x) => !x.repeated);
  const count = (kind: DecisionResultKind) => fresh.filter((x) => x.result === kind).length;
  try {
    await recordAuditEvent(getDb(), {
      actorUserId: userId,
      action: "message.batch_sent",
      outcome: "allowed",
      recordType: "role",
      recordId: roleId,
      details: {
        roleId,
        outcome,
        recipients: results.length,
        sent: count("sent"),
        failed: count("failed"),
        sending: count("sending"),
        scheduled: count("scheduled"),
        skipped: fresh.length - count("sent") - count("failed") - count("sending") - count("scheduled"),
        batchId,
        repeated: results.length - fresh.length,
      },
    });
  } catch (error) {
    // Each message already has its own events; the results still go back to the screen.
    console.error("message.batch_event_failed", { roleId, ...errorFields(error) });
  }
  const batchIds = [...new Set([...(fresh.some((x) => x.result === "scheduled") ? [batchId] : []), ...results.filter((x) => x.repeated && x.batchId).map((x) => x.batchId as string)])];
  return ok({ results, batchIds });
}
