import { and, eq, gt, gte, inArray, isNotNull, isNull, lte, min, ne, or, sql } from "drizzle-orm";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { churchDate, STALE_SENDING_MS } from "./model";
import * as schema from "./schema";

/**
 * "Told for this decision" (E05-REQ-42, story 5.5): the one rule the decision
 * readout, the batch, the profile's decision prompt and decision retries all
 * read. Kept in its own file so `messages.ts` and `decisions.ts` both use it
 * without an import cycle. No permission is checked: callers reach it through
 * `data/access/`.
 *
 * Evidence counts only for the application's current decision (`decided_at`):
 * - a Sent decision message recorded (`created_at`) at or after `decided_at`;
 * - a logged contact marked as the decision (`decision_marked_at`, or its
 *   `created_at` when unmarked by older code) at or after `decided_at`.
 * Its told date stays the message's `sent_at` or the contact's `contacted_on`,
 * so a contact logged after the decision but dated before it still counts as
 * told within 5 business days (AD-29). An application with no decision is
 * never told. Sending decision messages count the same way: only those
 * recorded for the current decision. A Scheduled one (story 9.4, E09-REQ-14) counts as being sent, never as told;
 * one held at its send-later time (Epic 16) is not on its way, so it counts as neither.
 */

export type ToldEvidence = {
  /** The church date the candidate was first told for the current decision, or null. */
  toldOn: string | null;
  /** A decision message for the current decision is Sending and under 10 minutes old. */
  sending: boolean;
  /** One for the current decision may have arrived: Sending 10 minutes or more, or Failed with no answer. */
  unconfirmed: boolean;
};

const markedAt = sql`coalesce(${schema.loggedContact.decisionMarkedAt}, ${schema.loggedContact.createdAt})`;

/** The evidence for each listed application, by id (an application with no decision has none). */
export async function toldEvidenceTx(tx: Tx, applicationIds: string[], now: Date = new Date()): Promise<Map<string, ToldEvidence>> {
  const result = new Map<string, ToldEvidence>();
  if (applicationIds.length === 0) return result;
  const forDecision = and(inArray(hiring.application.id, applicationIds), isNotNull(hiring.application.decidedAt));
  const decisionMessage = and(
    forDecision,
    eq(schema.message.kind, "decision"),
    gte(schema.message.createdAt, hiring.application.decidedAt),
  );
  // One after the other: a transaction is one connection.
  const sent = await tx
    .select({ applicationId: schema.message.applicationId, at: min(schema.message.sentAt) })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    // Story 9.5 (INV-5): a bounced decision message did not tell the candidate.
    .where(and(decisionMessage, eq(schema.message.status, "sent"), or(isNull(schema.message.delivery), ne(schema.message.delivery, "bounced"))))
    .groupBy(schema.message.applicationId);
  const logged = await tx
    .select({ applicationId: schema.loggedContact.applicationId, on: min(schema.loggedContact.contactedOn) })
    .from(schema.loggedContact)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.loggedContact.applicationId))
    .where(and(forDecision, eq(schema.loggedContact.isDecision, true), sql`${markedAt} >= ${hiring.application.decidedAt}`))
    .groupBy(schema.loggedContact.applicationId);
  const staleBefore = new Date(now.getTime() - STALE_SENDING_MS);
  const sending = await tx
    .selectDistinct({ applicationId: schema.message.applicationId })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    // Story 9.4 (E09-REQ-14): a Scheduled message is on its way (not a second batch's to send) but not yet "told".
    .where(and(decisionMessage, or(and(eq(schema.message.status, "sending"), gt(schema.message.updatedAt, staleBefore)), and(eq(schema.message.status, "scheduled"), isNull(schema.message.heldReason)))));
  const stale = await tx
    .selectDistinct({ applicationId: schema.message.applicationId })
    .from(schema.message)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.message.applicationId))
    // Failed with no answer from the service counts the same: it may have arrived. Not one from before "send nothing".
    .where(
      and(
        decisionMessage,
        or(
          and(eq(schema.message.status, "sending"), lte(schema.message.updatedAt, staleBefore)),
          and(eq(schema.message.failure, "unreachable"), or(isNull(hiring.application.noMessageAt), gt(schema.message.createdAt, hiring.application.noMessageAt))),
        ),
      ),
    );
  const sentOn = new Map(sent.filter((s) => s.at).map((s) => [s.applicationId, churchDate(s.at as Date)]));
  const loggedOn = new Map(logged.filter((l) => l.on).map((l) => [l.applicationId, l.on as string]));
  const pending = new Set(sending.map((s) => s.applicationId));
  const unconfirmed = new Set(stale.map((s) => s.applicationId));
  for (const id of applicationIds) {
    // The earlier of the first Sent decision's date and the first logged decision's date (ISO dates compare as text).
    const toldOn = [sentOn.get(id), loggedOn.get(id)].filter((d): d is string => !!d).sort()[0] ?? null;
    result.set(id, { toldOn, sending: pending.has(id), unconfirmed: unconfirmed.has(id) });
  }
  return result;
}

/** E05-REQ-42: whether the application is told for its current decision (false with no decision). */
export async function isToldTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<boolean> {
  return ((await toldEvidenceTx(tx, [applicationId], now)).get(applicationId)?.toldOn ?? null) !== null;
}
