// A message the dashboard sends by itself, recorded in the caller's transaction.

import { v7 as uuidv7 } from "uuid";
import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { getDb, type Tx } from "@/data/platform/db";
import { type EmailAttachment } from "@/data/platform/email";
import {
  BODY_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  systemMessageKinds,
  type SystemMessageKind,
} from "../model";
import { replyAddressTx } from "../inbound";
import * as schema from "../schema";
import { SUBJECT_ONE_LINE } from "./refusals";
import { recipientTx, replyToNowTx } from "./recipient";
import type { OutgoingMessage } from "./create";
import { deliverMessage, settleMessageTx } from "./send-and-settle";

/** A system job sending without a person (structurally `SystemActor` in `data/access/`). */
export type SystemSender = { kind: "system"; job: string };

export type SystemMessageInput = {
  applicationId: string;
  kind: SystemMessageKind;
  subject: string;
  body: string;
  /** Text (a personal link) that is sent but never stored: replaced by "[personal link]" in the stored copy. */
  redact?: string[];
  /** Epic 14: Reply-To for this send, in place of EMAIL_REPLY_TO (the scheduler's address on an interview booking). */
  replyTo?: string | null;
  /** Epic 14: files sent with the email and never stored (an interview's `invite.ics`). */
  attachments?: EmailAttachment[];
};

export const PERSONAL_LINK = "[personal link]";

/**
 * A system send's subject or body is out of bounds. Thrown before any SQL
 * runs, so the caller can catch it and its transaction is still usable.
 */
export class SystemMessageInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SystemMessageInputError";
  }
}

const codePoints = (s: string) => [...s].length;

/** The same limits as a staff send (and the table's checks), for the text sent and the text stored. */
function checkSystemText(subject: string, body: string) {
  if (subject.trim() === "" || codePoints(subject) > SUBJECT_MAX_LENGTH) throw new SystemMessageInputError("The subject must be 1 to 200 characters.");
  if (/[\r\n]/.test(subject)) throw new SystemMessageInputError(SUBJECT_ONE_LINE);
  if (body.trim() === "" || codePoints(body) > BODY_MAX_LENGTH) throw new SystemMessageInputError("The body must be 1 to 10,000 characters.");
}

export type QueuedSystemMessage = { messageId: string; send: () => Promise<"sent" | "failed"> };

/**
 * The system send for E04 (arch-epic "Contract offered to E04", AD-25), in
 * the CALLER's transaction: records the message as Sending to the
 * application's own person's address (INV-8), with no sender, Reply-To
 * EMAIL_REPLY_TO (or none), and `message.created` as the system actor
 * (`details.actor: "system"`, ids and enums only). Every `redact` string is
 * replaced by "[personal link]" in the stored subject and body (`redacted`
 * then true). Null, storing nothing, when the person has no email address or
 * the application is unknown. A subject or body out of bounds (sent or
 * stored) throws SystemMessageInputError before any SQL runs.
 *
 * The returned `send()` holds the unredacted text. The caller calls it after
 * its transaction commits (never inside it): it sends with the message id as
 * the idempotency key, then settles in its own transaction (`message.delivered`
 * or `message.failed`, history with no actor). It never throws.
 */
export async function queueSystemMessageTx(tx: Tx, actor: SystemSender, input: SystemMessageInput): Promise<QueuedSystemMessage | null> {
  if (actor?.kind !== "system") throw new Error("queueSystemMessageTx needs a system actor");
  if (!(systemMessageKinds as readonly string[]).includes(input.kind)) throw new Error("queueSystemMessageTx needs a system message kind");
  const hide = (text: string) => (input.redact ?? []).filter((r) => r !== "").reduce((t, r) => t.split(r).join(PERSONAL_LINK), text);
  const storedSubject = hide(input.subject);
  const storedBody = hide(input.body);
  checkSystemText(input.subject, input.body);
  checkSystemText(storedSubject, storedBody);
  const recipient = await recipientTx(tx, input.applicationId);
  if (!recipient?.email) return null;

  const redacted = storedSubject !== input.subject || storedBody !== input.body;
  // A caller's own Reply-To (an interview's scheduler) stands; otherwise replies go to the profile when set up.
  const replyTo =
    input.replyTo === undefined
      ? ((await replyAddressTx(tx, input.applicationId, null)) ?? (process.env.EMAIL_REPLY_TO?.trim() || null))
      : await replyToNowTx(tx, input.replyTo);
  const now = new Date();
  const messageId = uuidv7();
  await tx.insert(schema.message).values({
    id: messageId,
    applicationId: input.applicationId,
    kind: input.kind,
    templateId: null,
    toEmail: recipient.email,
    replyTo,
    subject: storedSubject,
    body: storedBody,
    status: "sending",
    attempts: 1,
    idempotencyKey: messageId,
    redacted,
    sentBy: null,
    createdAt: now,
    updatedAt: now,
  });
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: "message.created",
    outcome: "allowed",
    recordType: "message",
    recordId: messageId,
    details: { applicationId: input.applicationId, roleId: recipient.roleId, kind: input.kind, status: "sending", attempts: 1, redacted, actor: "system" },
  });

  const outgoing: OutgoingMessage = {
    messageId,
    applicationId: input.applicationId,
    roleId: recipient.roleId,
    templateId: null,
    kind: input.kind,
    toEmail: recipient.email,
    replyTo,
    subject: input.subject,
    body: input.body,
    attempts: 1,
    idempotencyKey: messageId,
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
  };
  const send = async (): Promise<"sent" | "failed"> => {
    const delivery = await deliverMessage(outgoing);
    try {
      await getDb().transaction(async (settleTx) => {
        const settled = await settleMessageTx(settleTx, outgoing, null, delivery);
        if (!settled) return;
        await recordAuditEvent(settleTx, {
          actorUserId: null,
          action: settled.status === "sent" ? "message.delivered" : "message.failed",
          outcome: "allowed",
          recordType: "message",
          recordId: messageId,
          details: {
            applicationId: settled.applicationId,
            kind: settled.kind,
            status: settled.status,
            attempts: settled.attempts,
            ...(settled.failure ? { failure: settled.failure } : {}),
            actor: "system",
          },
        });
      });
    } catch (error) {
      console.error("message.settle_failed", { messageId, ...errorFields(error) });
    }
    return delivery.ok ? "sent" : "failed";
  };
  return { messageId, send };
}
