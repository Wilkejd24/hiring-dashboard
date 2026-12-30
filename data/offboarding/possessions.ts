// What a staff member has. Each `…Tx` takes an open transaction and checks no permission.

import { and, asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import type { Tx } from "@/data/platform/db";
import type { PossessionInput } from "./possession-input";
import { OTHER } from "./possession-kinds";
import { possession } from "./schema";

export const LINE_GONE = "That line is no longer there.";

export type PossessionLine = Pick<typeof possession.$inferSelect, "id" | "kind" | "label" | "has" | "note" | "givenOn">;

/** The lines on record. A kind with no line is not on record. */
export async function listPossessionsTx(tx: Tx, personId: string): Promise<PossessionLine[]> {
  return tx
    .select({ id: possession.id, kind: possession.kind, label: possession.label, has: possession.has, note: possession.note, givenOn: possession.givenOn })
    .from(possession)
    .where(eq(possession.personId, personId))
    .orderBy(asc(possession.id));
}

/**
 * Saves one line. "Not on record" takes the line away. A line added by hand is only kept while they
 * have it: there is nothing to say about a thing nobody listed and they never had.
 */
export async function savePossessionTx(tx: Tx, actorUserId: string, personId: string, input: PossessionInput): Promise<void> {
  const [person] = await tx.select({ id: user.id }).from(user).where(eq(user.id, personId));
  if (!person) throw new HiringInputError("not_found", "That user does not exist.");
  const other = input.kind === OTHER;
  const which = and(eq(possession.personId, personId), eq(possession.kind, input.kind), other && input.id ? eq(possession.id, input.id) : undefined);
  const has = input.state === "has";
  const values = { label: input.label, has, note: input.note, givenOn: input.givenOn, updatedBy: actorUserId, updatedAt: new Date() };

  if (other && input.id) {
    const changed = has ? await tx.update(possession).set(values).where(which).returning({ id: possession.id }) : await tx.delete(possession).where(which).returning({ id: possession.id });
    if (changed.length === 0) throw new HiringInputError("not_found", LINE_GONE);
    return;
  }
  if (input.state === "unknown" || (other && !has)) {
    if (!other) await tx.delete(possession).where(which);
    return;
  }
  const insert = tx.insert(possession).values({ id: uuidv7(), personId, kind: input.kind, ...values });
  if (other) await insert;
  else await insert.onConflictDoUpdate({ target: [possession.personId, possession.kind], targetWhere: sql`${possession.kind} <> 'other'`, set: values });
}
