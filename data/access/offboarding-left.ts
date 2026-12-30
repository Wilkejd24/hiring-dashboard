// What the portal still holds for someone leaving: the two steps that tick themselves read it here.

import { and, desc, eq } from "drizzle-orm";
import { auditEvent, user } from "@/data/core/schema";
import * as s from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { toHandIn } from "@/data/receipts/hand-in";
import { handInTotals } from "@/data/receipts/hand-in-model";
import { leftTimeOff } from "@/data/time-off/queries";
import { leftInterviewsTx, leftLinksTx, type Leaving } from "./leaving-hiring";
import type { Viewer } from "./role-limit";

export type LeftCounts = { receipts: number; trips: number; totalCents: number };
export type LeftListed = Leaving & { timeOff: { approver: boolean; waiting: number } | null };

/** Counts only: nothing of an active person's receipts is opened. */
export async function leftReceiptsTx(tx: Tx, personId: string): Promise<LeftCounts> {
  const all = await toHandIn(tx, personId);
  return { receipts: all.receipts.length, trips: all.trips.length, totalCents: handInTotals(all.receipts, all.trips).totalCents };
}

/** Links, interviews, the hiring calendar and time off. Roles the reader can't see are only counted. */
export async function leftListedTx(tx: Tx, reader: Viewer, personId: string, now: Date): Promise<LeftListed> {
  const links = await leftLinksTx(tx, reader, personId);
  const interviews = await leftInterviewsTx(tx, reader, personId, now);
  const [calendar] = await tx.select({ id: s.calendarConnection.id }).from(s.calendarConnection).where(eq(s.calendarConnection.connectedBy, personId)).limit(1);
  const timeOff = await leftTimeOff(tx, personId);
  return { ...links, ...interviews, calendar: !!calendar, timeOff: timeOff.approver || timeOff.waiting ? timeOff : null };
}

export const nothingListed = (l: LeftListed) => l.links.length + l.hiddenLinks + l.interviews.length + l.hiddenInterviews === 0 && !l.calendar && !l.timeOff;

/** When and by whom their portal access was last turned off. */
export async function accessOffTx(tx: Tx, personId: string): Promise<{ at: Date; by: string } | null> {
  const [row] = await tx
    .select({ at: auditEvent.occurredAt, by: user.name })
    .from(auditEvent)
    .innerJoin(user, eq(user.id, auditEvent.actorUserId))
    .where(and(eq(auditEvent.recordId, personId), eq(auditEvent.action, "user.deactivated"), eq(auditEvent.outcome, "allowed")))
    .orderBy(desc(auditEvent.occurredAt))
    .limit(1);
  return row ?? null;
}
