// The one place to import the message, template, contact and decision batch operations from; each job is in its own file beside this one.

/**
 * Messages through the data access layer (E05-REQ-01..17, 40, AD-4, AD-25).
 * Drafting, sending and retrying need `message.send` (hiring manager, admin);
 * listing needs `candidate.view` (interviewers too, D7). Audit details hold
 * only ids, enum values and counts: never addresses, subjects or bodies.
 */

export type { AttachableFile } from "@/data/comms/attachments";
export type { ContactItem, LastContact } from "@/data/comms/contacts";
export type { MessageDraft, TemplateOption } from "@/data/comms/messages/templates";
export type { MessageItem } from "@/data/comms/messages/list";
export type { ReplyItem } from "@/data/comms/inbound";
export type { NoMessageView } from "@/data/comms/no-message";
export type { TemplateItem } from "@/data/comms/templates";
export { DUPLICATE_TEMPLATE_NAME, TEMPLATE_CHANGED, TEMPLATE_GONE } from "@/data/comms/templates";
/**
 * E04's system send (arch-epic "Contract offered to E04"): runs in the
 * caller's transaction with the `comms` system actor (`COMMS_ACTOR` in
 * `./index`); call the returned `send()` after commit. See `data/comms/messages/`.
 */
export { MESSAGE_NOT_FOUND } from "@/data/comms/messages/refusals";
export {
  queueSystemMessageTx,
  PERSONAL_LINK,
  SystemMessageInputError,
  type QueuedSystemMessage,
  type SystemMessageInput,
} from "@/data/comms/messages/system-send";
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
export type { DecisionRecipient } from "@/data/comms/decisions";
export { BATCH_TOO_BIG, ROLE_NOT_ENDED } from "@/data/comms/decisions";

export { type MessageSent, deliverAndSettle, DECISION_SEND_INTERVAL_MS } from "./message-delivery";
export { listMessageTemplates, listReplies, listMessages, draftMessage, listAttachableFiles } from "./message-reads";
export { sendMessage, retryMessage, RESEND_CONFIRM_REQUIRED, resendMessage } from "./message-send";
export { rescheduleMessage, cancelMessage, sendMessageNow, cancelDecisionBatch } from "./message-held";
export { type MessageReleaseRun, RELEASE_LIMIT, runMessageRelease } from "./message-release";
export { listAllTemplates, getWelcomeTemplateNotices, createTemplate, updateTemplate, retireTemplate, restoreTemplate } from "./message-templates";
export { listContacts, logContact, type ContactCorrection, correctContact } from "./contact-log";
export { type DecisionBatchScreen, listDecisionRecipients } from "./decision-recipients";
export { type DecisionResultKind, type DecisionResult, type DecisionBatchResult, sendDecisionBatch } from "./decision-batch";
