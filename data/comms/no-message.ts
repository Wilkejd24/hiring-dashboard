// "Don't send anything": when that choice stands, and the one place it is saved.

import { and, eq, gte } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import { appendHistoryTx } from "@/data/hiring/history";
import type { ApplicationOutcome } from "@/data/hiring/model";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { toldEvidenceTx } from "./told";

/*
 * "Not to be told" is its own fact, beside "told" (`./told.ts`): someone chosen to be sent nothing was never told, and
 * is never counted as told. Like told evidence, the choice counts only for the current decision (`decided_at`), and
 * only for Declined. A message or logged decision after it tells them, and then told is what counts.
 */

export function noMessageStands(a: { outcome: ApplicationOutcome | null; decidedAt: Date | null; noMessageAt: Date | null }): boolean {
  return a.outcome === "declined" && a.decidedAt !== null && a.noMessageAt !== null && a.noMessageAt.getTime() >= a.decidedAt.getTime();
}

export const NOT_DECLINED = "Only someone who was declined can be sent nothing.";
export const ALREADY_TOLD = "They have already been told.";
export const SCHEDULED_FIRST = "A decision message to them is scheduled. Cancel it on their profile first.";
export const MAY_BE_GOING = "A decision message may already be on its way to them. Check their profile first.";
export const CHOSE_NOTHING = "You chose to send them nothing. Use “Send a message after all” on their profile.";

const facts = {
  roleId: hiring.application.roleId,
  outcome: hiring.application.outcome,
  decidedAt: hiring.application.decidedAt,
  noMessageAt: hiring.application.noMessageAt,
};

/** Whether the choice stands, with the application row locked: a decision message and the choice wait for each other. */
export async function lockNoMessageTx(tx: Tx, applicationId: string): Promise<boolean> {
  const [app] = await tx.select(facts).from(hiring.application).where(eq(hiring.application.id, applicationId)).for("update");
  return app ? noMessageStands(app) : false;
}

/**
 * Saves the choice and its history entry. Refused for anyone not Declined or already told, and while a decision
 * message is Scheduled (held ones too) or may be going. Choosing twice changes nothing. Null when unknown.
 */
export async function chooseNoMessageTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  now: Date = new Date(),
): Promise<{ applicationId: string; roleId: string; changed: boolean } | null> {
  const [app] = await tx.select(facts).from(hiring.application).where(eq(hiring.application.id, applicationId)).for("update");
  if (!app) return null;
  if (app.outcome !== "declined" || !app.decidedAt) throw new HiringInputError("invalid_input", NOT_DECLINED);
  const result = { applicationId, roleId: app.roleId };
  if (noMessageStands(app)) return { ...result, changed: false };
  if ((await toldEvidenceTx(tx, [applicationId], now)).get(applicationId)?.toldOn) throw new HiringInputError("invalid_input", ALREADY_TOLD);
  const decision = and(eq(schema.message.applicationId, applicationId), eq(schema.message.kind, "decision"));
  const [scheduled] = await tx.select({ id: schema.message.id }).from(schema.message).where(and(decision, eq(schema.message.status, "scheduled"))).limit(1);
  if (scheduled) throw new HiringInputError("invalid_input", SCHEDULED_FIRST);
  const [sending] = await tx
    .select({ id: schema.message.id })
    .from(schema.message)
    .where(and(decision, eq(schema.message.status, "sending"), gte(schema.message.createdAt, app.decidedAt)))
    .limit(1);
  if (sending) throw new HiringInputError("invalid_input", MAY_BE_GOING);
  // Never before the decision it belongs to, even by a millisecond of clock.
  const at = now.getTime() < app.decidedAt.getTime() ? app.decidedAt : now;
  await tx.update(hiring.application).set({ noMessageAt: at, noMessageBy: actorUserId, updatedAt: at }).where(eq(hiring.application.id, applicationId));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "no_message" });
  return { ...result, changed: true };
}

/** What the profile shows: who chose and when, while they are still not told. `onItsWay`: a message sent after all has not settled. */
export type NoMessageView = { at: Date; byName: string; onItsWay: boolean };

export async function noMessageViewTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<NoMessageView | null> {
  const [app] = await tx
    .select({ ...facts, byName: user.name })
    .from(hiring.application)
    .leftJoin(user, eq(user.id, hiring.application.noMessageBy))
    .where(eq(hiring.application.id, applicationId));
  if (!app || !noMessageStands(app)) return null;
  const told = (await toldEvidenceTx(tx, [applicationId], now)).get(applicationId);
  if (told?.toldOn) return null;
  return { at: app.noMessageAt!, byName: app.byName ?? "", onItsWay: Boolean(told?.sending || told?.unconfirmed) };
}
