import { recordAuditEvent } from "@/src/core/audit";
import { fieldErrors, isUniqueViolation } from "@/src/core/errors";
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
  MESSAGE_NOT_FOUND,
  type AlreadyRecorded,
  type MessageDraft,
  type MessageItem,
  type OutgoingMessage,
  type RetryPrepared,
  type SettledMessage,
  type TemplateOption,
} from "@/src/comms/messages";
import type { MessageStatus } from "@/src/comms/model";
import {
  createTemplateTx,
  DUPLICATE_TEMPLATE_NAME,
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
import { contactSchema, lastContactByApplicationTx, listContactsTx, logContactTx, type ContactItem, type ContactLogged, type LastContact } from "@/src/comms/contacts";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor, type Tx } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Messages through the data access layer (E05-REQ-01..17, 40, AD-4, AD-25).
 * Drafting, sending and retrying need `message.send` (hiring manager, admin);
 * listing needs `candidate.view` (interviewers too, D7). Audit details hold
 * only ids, enum values and counts: never addresses, subjects or bodies.
 */

export type { ContactItem, LastContact, MessageDraft, MessageItem, TemplateItem, TemplateOption };
export { DUPLICATE_TEMPLATE_NAME, TEMPLATE_CHANGED, TEMPLATE_GONE };

/**
 * E04's system send (arch-epic "Contract offered to E04"): runs in the
 * caller's transaction with the `comms` system actor (`COMMS_ACTOR` in
 * `./index`); call the returned `send()` after commit. See `src/comms/messages.ts`.
 */
export {
  MESSAGE_NOT_FOUND,
  queueSystemMessageTx,
  PERSONAL_LINK,
  SystemMessageInputError,
  type QueuedSystemMessage,
  type SystemMessageInput,
} from "@/src/comms/messages";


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
          status: "sending",
          attempts: m.attempts,
        }),
      },
      async (tx, a) => {
        senderId = a.userId;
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
  return getDb().transaction((tx) => listAllTemplatesTx(tx));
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
 * E05-REQ-29: the application's logged contacts, newest first, and its last
 * contact (E05-REQ-24..26). Like messages, the read records no event of its
 * own (`application.viewed` covers the profile).
 */
export async function listContacts(
  actor: Actor | null,
  applicationId: string,
  now: Date = new Date(),
): Promise<{ contacts: ContactItem[]; lastContact: LastContact | null }> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction(async (tx) => ({
    contacts: await listContactsTx(tx, applicationId),
    lastContact: (await lastContactByApplicationTx(tx, [applicationId], now)).get(applicationId) ?? null,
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
      (tx, a) => logContactTx(tx, applicationId, a.userId, parsed.data, now),
    );
    return logged ? ok({ contactId: logged.contactId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
