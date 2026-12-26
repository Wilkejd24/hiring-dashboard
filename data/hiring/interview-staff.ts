// Who can be an interviewer, and the locks that stop one person being booked twice.

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { can, type Access } from "@/data/identity/permissions";
import { accessColumns, whoCan } from "@/data/identity/who-can";
import type { Tx } from "@/data/platform/db";

/** `hiring`: they may view candidates, so they may be asked and emailed about one (story 19.1). Checked again when sending. */
export type StaffChoice = { id: string; name: string; email: string; hiring: boolean };

const staffChoice = { id: user.id, name: user.name, email: user.email, ...accessColumns };
const choices = (rows: ({ id: string; name: string; email: string } & Access)[]): StaffChoice[] =>
  rows.map((row) => ({ id: row.id, name: row.name, email: row.email, hiring: can(row, "candidate.view") }));

/** The active users who may view candidates, by name: who can be an interviewer (E14-REQ-11; story 19.1). */
export async function activeStaffTx(tx: Tx): Promise<StaffChoice[]> {
  const rows = await tx
    .select(staffChoice)
    .from(user)
    .where(and(eq(user.active, true), whoCan("candidate.view")))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  return choices(rows);
}

/** The staff users with these ids (only the active ones who may view candidates with `activeOnly`), in id order (the order their locks are taken in). */
export async function staffByIdsTx(tx: Tx, ids: string[], options: { activeOnly?: boolean } = {}): Promise<StaffChoice[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select(staffChoice)
    .from(user)
    .where(options.activeOnly ? and(inArray(user.id, ids), eq(user.active, true), whoCan("candidate.view")) : inArray(user.id, ids))
    .orderBy(asc(user.id));
  return choices(rows);
}

/**
 * E14-REQ-14: one transaction advisory lock per interviewer, in id order
 * (`interview-schedule:<user id>`), so two bookings for the same person cannot
 * both take the same time. Held until the transaction ends.
 */
export async function lockInterviewersTx(tx: Tx, userIds: string[]): Promise<void> {
  for (const id of [...new Set(userIds)].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`interview-schedule:${id}`}, 0))`);
  }
}
