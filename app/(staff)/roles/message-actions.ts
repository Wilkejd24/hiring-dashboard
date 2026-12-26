"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import {
  cancelDecisionBatch,
  cancelMessage,
  correctContact,
  draftMessage,
  listAttachableFiles,
  logContact,
  rescheduleMessage,
  resendMessage,
  retryMessage,
  sendDecisionBatch,
  sendMessage,
  sendMessageNow,
  type AttachableFile,
  type DecisionBatchResult,
  type MessageDraft,
} from "@/data/access/messages";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import type { AttachmentRef } from "@/data/comms/attachment-limits";
import type { MessageStatus } from "@/data/comms/model";
import type { SendLaterTime } from "@/data/comms/send-later";
import { roleIdSchema } from "@/data/hiring/roles";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for the profile's Messages card (E05-UJ-1). */

const FAILED_MESSAGE = "Couldn't reach the dashboard. Check your connection and try again.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** An unexpected error becomes a form error, so the dialog keeps what was typed (E02-UX-99). */
async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("message action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}

/** E05-REQ-02, AD-26: the template filled in on the server; the client never fills fill-ins. */
export async function draftMessageAction(applicationId: string, templateId: string): Promise<ActionResult<MessageDraft>> {
  const who = await actor();
  return guarded(() => draftMessage(who, applicationId, templateId));
}

export type SendResult = ActionResult<{ status: MessageStatus; sendAfter?: Date | null }>;

/** E05-REQ-01..11: Send. A failed send is ok with status `failed`. */
export async function sendMessageAction(
  applicationId: string,
  input: {
    messageId: string;
    templateId: string | null;
    kind: string;
    subject: string;
    body: string;
    attachments?: AttachmentRef[];
    sendLater?: SendLaterTime | null;
  },
): Promise<SendResult> {
  const who = await actor();
  const result = await guarded(() => sendMessage(who, applicationId, input));
  if (result.ok) revalidatePath("/", "layout");
  return result.ok ? { ok: true, data: { status: result.data.status, sendAfter: result.data.sendAfter } } : result;
}

/** Epic 16: the files the dialog can attach. */
export async function attachableFilesAction(applicationId: string): Promise<AttachableFile[]> {
  return listAttachableFiles(await actor(), applicationId);
}

/** Epic 16: a new time for a message set to send later. */
export async function rescheduleMessageAction(messageId: string, when: SendLaterTime): Promise<ActionResult<{ messageId: string; sendAfter: Date }>> {
  const who = await actor();
  const result = await guarded(() => rescheduleMessage(who, messageId, when));
  revalidatePath("/", "layout");
  return result;
}

/** E05-REQ-12: Try again on a Failed message. */
export async function retryMessageAction(messageId: string): Promise<SendResult> {
  const who = await actor();
  const result = await guarded(() => retryMessage(who, messageId));
  revalidatePath("/", "layout");
  return result.ok ? { ok: true, data: { status: result.data.status } } : result;
}

/** Story 6.10: Send again on a stuck Sending message 23 hours or more old, once the sender confirms it wasn't received. */
export async function resendMessageAction(messageId: string, confirmed: boolean): Promise<SendResult> {
  const who = await actor();
  const result = await guarded(() => resendMessage(who, messageId, confirmed));
  revalidatePath("/", "layout");
  return result.ok ? { ok: true, data: { status: result.data.status } } : result;
}

export type LogContactResult = ActionResult<{ contactId: string }>;

/** E05-REQ-28..30: Log contact. */
export async function logContactAction(
  applicationId: string,
  input: { contactedOn: string; way: string; note: string; isDecision: boolean },
): Promise<LogContactResult> {
  const who = await actor();
  const result = await guarded(() => logContact(who, applicationId, input));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export type CorrectContactResult = ActionResult<{ changed: boolean }>;

/** E05-REQ-47..49 (D12): Correct a logged contact's date or decision tick, with a reason. */
export async function correctContactAction(contactId: string, input: { contactedOn: string; isDecision: boolean; reason: string }): Promise<CorrectContactResult> {
  const who = await actor();
  const result = await guarded(() => correctContact(who, contactId, input));
  if (result.ok && result.data.changed) revalidatePath("/", "layout");
  return result;
}

export type DecisionBatchActionResult = ActionResult<DecisionBatchResult>;

/** E05-REQ-34..39: Send decision messages. Each recipient's result comes back when the batch is done. */
export async function sendDecisionBatchAction(
  roleId: string,
  input: {
    outcome: string;
    templateId: string | null;
    subject: string;
    body: string;
    recipients: { applicationId: string; messageId: string }[];
  },
): Promise<DecisionBatchActionResult> {
  const who = await actor();
  const result = await guarded(() => sendDecisionBatch(who, roleId, input));
  // Only the role page and the roles home: the batch screen shows the results returned here
  // (re-rendering it would also record a second message.batch_opened).
  revalidatePath(`/roles/${roleId}`);
  revalidatePath("/");
  revalidatePath("/today");
  return result;
}

/** E09-REQ-12: Cancel on a Scheduled message. */
export async function cancelMessageAction(messageId: string): Promise<ActionResult<{ messageId: string }>> {
  const who = await actor();
  const result = await guarded(() => cancelMessage(who, messageId));
  revalidatePath("/", "layout");
  return result;
}

/** E09-REQ-13: Send now on a Scheduled message. A failed send is ok with status `failed`. */
export async function sendNowAction(messageId: string): Promise<SendResult> {
  const who = await actor();
  const result = await guarded(() => sendMessageNow(who, messageId));
  revalidatePath("/", "layout");
  return result.ok ? { ok: true, data: { status: result.data.status } } : result;
}

/** E09-REQ-16: Cancel all on a decision batch's still-Scheduled messages. */
export async function cancelBatchAction(batchIds: string[], roleId: string): Promise<ActionResult<{ cancelled: number; remaining: number }>> {
  const who = await actor();
  let cancelled = 0;
  let remaining = 0;
  for (const batchId of batchIds.slice(0, 20)) {
    const result = await guarded(() => cancelDecisionBatch(who, batchId));
    if (!result.ok) return result;
    cancelled += result.data.cancelled;
    remaining += result.data.remaining;
  }
  // The batch screen keeps its own results; the role page and the roles home update.
  if (roleIdSchema.safeParse(roleId).success) revalidatePath(`/roles/${roleId}`);
  revalidatePath("/");
  revalidatePath("/today");
  return { ok: true, data: { cancelled, remaining } };
}
