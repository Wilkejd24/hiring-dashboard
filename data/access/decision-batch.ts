// Sends the decision messages of an ended role, one for each person.

import { v7 as uuidv7 } from "uuid";
import { recordAuditEvent } from "@/data/core/audit";
import { fieldErrors } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { createMessageTx, type OutgoingMessage } from "@/data/comms/messages/create";
import { TEMPLATE_NOT_FOUND } from "@/data/comms/messages/refusals";
import { messageSchema } from "@/data/comms/messages/input";
import {
  checkDecisionTx,
  decisionBatchContextTx,
  decisionBatchSchema,
  isEndedRole,
  messageOwnerTx,
  ROLE_NOT_ENDED,
  type DecisionBatchContext,
} from "@/data/comms/decisions";
import { fillInValues, fillTemplate, unknownFillIns } from "@/data/comms/fill-ins";
import type { DecidedOutcome } from "@/data/comms/model";
import { HiringInputError } from "@/data/hiring/errors";
import { roleIdSchema } from "@/data/hiring/roles";
import { getDb } from "@/data/platform/db";
import { AccessRefusedError, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { deliverAndSettle, settledByUser, DECISION_SEND_INTERVAL_MS, sleep } from "./message-delivery";
import { isLiveRole } from "./decision-recipients";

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
  | "by_choice"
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
    return { applicationId: r.applicationId, result: sent.unsure ? "sending" : sent.status, messageId: sent.messageId };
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
