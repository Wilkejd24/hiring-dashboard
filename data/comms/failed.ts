// When a message that didn't go still needs a person: "Message failed" in Needs you, and what clears it.

import { and, eq, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { person } from "@/data/core/schema";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { retryBlock } from "./messages/retry";
import { retryRule, sameAddress, sendableMessageKinds, STALE_SENDING_MS, type MessageKind } from "./model";
import * as schema from "./schema";
import { toldEvidenceTx } from "./told";

/** "New welcome email" answers a failed reminder, so the two count as one kind. */
const family = (kind: MessageKind) => (kind === "welcome_reminder" ? "welcome" : kind);

/**
 * Of these applications, those with a message that didn't go and still matters: Failed, Sending for 10 minutes or
 * more, or cancelled because the address changed.
 * It stops mattering when: a retry sent it; a newer message of its kind was sent after it; or, for a decision
 * message, the person was told another way, the decision changed or was reopened, or nothing was chosen to be sent.
 * One that retrying won't settle (cancelled, the address changed, it held a private link, it is an automatic or
 * interview email, it was refused again, or it may have arrived too long ago) also clears with any later message a person sends, or a logged contact: never a stuck line.
 * Archived people are never listed.
 */
export async function failedMessageApplicationsTx(tx: Tx, applicationIds: string[], now: Date = new Date()): Promise<Set<string>> {
  const { message, loggedContact } = schema;
  if (applicationIds.length === 0) return new Set();
  const stuck = await tx
    .select({
      applicationId: message.applicationId,
      kind: message.kind,
      status: message.status,
      failure: message.failure,
      redacted: message.redacted,
      attempts: message.attempts,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      scheduledFor: message.scheduledFor,
      toEmail: message.toEmail,
      currentEmail: person.email,
      decidedAt: hiring.application.decidedAt,
      noMessageAt: hiring.application.noMessageAt,
    })
    .from(message)
    .innerJoin(hiring.application, eq(hiring.application.id, message.applicationId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(
      and(
        inArray(message.applicationId, applicationIds),
        isNull(person.archivedAt),
        or(
          eq(message.status, "failed"),
          and(eq(message.status, "sending"), lte(message.updatedAt, new Date(now.getTime() - STALE_SENDING_MS))),
          // Stopped in the undo window because the address changed: nobody asked for that, so it is said.
          eq(message.cancelReason, "address_changed"),
        ),
      ),
    );
  if (stuck.length === 0) return new Set();
  const ids = [...new Set(stuck.map((m) => m.applicationId))];
  // A bounced message reached nobody, so it clears nothing.
  const sent = await tx
    .select({ applicationId: message.applicationId, kind: message.kind, sentAt: message.sentAt, sentBy: message.sentBy, toEmail: message.toEmail })
    .from(message)
    .where(and(inArray(message.applicationId, ids), eq(message.status, "sent"), or(isNull(message.delivery), ne(message.delivery, "bounced"))));
  const contacts = await tx
    .select({ applicationId: loggedContact.applicationId, createdAt: loggedContact.createdAt })
    .from(loggedContact)
    .where(inArray(loggedContact.applicationId, ids));
  const told = await toldEvidenceTx(tx, ids, now);
  const result = new Set<string>();
  for (const m of stuck) {
    // A cancelled one never went, and the tick may stop it after its replacement left: count from when it was written.
    const cancelled = m.status === "cancelled";
    const after = (x: { applicationId: string }, at: Date | null) => x.applicationId === m.applicationId && at !== null && at > (cancelled ? m.createdAt : m.updatedAt);
    const answers = sent.filter((s) => after(s, s.sentAt) && (!cancelled || sameAddress(m.currentEmail, s.toEmail)));
    if (answers.some((s) => family(s.kind) === family(m.kind))) continue;
    if (retryBlock(m.kind, m.createdAt, m.decidedAt, Boolean(told.get(m.applicationId)?.toldOn), m.noMessageAt)) continue;
    // Nor is there a way out by retrying when it was refused again, or when staff can't write one of its kind.
    const again =
      (sendableMessageKinds as readonly string[]).includes(m.kind) &&
      !(m.failure === "refused" && m.attempts > 1) &&
      !m.redacted &&
      sameAddress(m.currentEmail, m.toEmail) &&
      retryRule(m.status, m.updatedAt, m.scheduledFor ?? m.createdAt, now, m.failure) === "retry";
    if (!again && (answers.some((s) => s.sentBy) || contacts.some((c) => after(c, c.createdAt)))) continue;
    result.add(m.applicationId);
  }
  return result;
}
