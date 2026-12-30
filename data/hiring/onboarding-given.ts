// Story 26.10: what a new hire was given. Each `…Tx` takes an open transaction and checks no permission.
// Until a Portal admin names their portal account the record is the ticked steps themselves; after, it is `possession`.

import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import { user } from "@/data/core/schema";
import { OTHER } from "@/data/offboarding/possession-kinds";
import { possession } from "@/data/offboarding/schema";
import type { Tx } from "@/data/platform/db";
import { PORTAL, type Gives } from "./onboarding-gives";
import * as schema from "./schema";

/**
 * Brings one kind of thing in the named account's record into step with the ticks. A thing the person already has from
 * somewhere else is never written over. "They don't have one" is: the tick says they now do. Unticking, or naming
 * another account, then takes the line away, and that kind reads as not on record, not as "no" again: the earlier
 * answer is not kept. An offboarding then asks about it as about anything not on record.
 */
export async function syncGivenTx(tx: Tx, onboardingId: string, kind: Gives, actorUserId: string): Promise<void> {
  if (kind === PORTAL) return;
  const [ob] = await tx.select({ personId: schema.onboarding.staffUserId }).from(schema.onboarding).where(eq(schema.onboarding.id, onboardingId));
  if (!ob?.personId) return;
  const [done] = await tx
    .select({ note: schema.onboardingTask.givenNote, at: schema.onboardingTask.doneAt, by: schema.onboardingTask.doneBy })
    .from(schema.onboardingTask)
    .where(and(eq(schema.onboardingTask.onboardingId, onboardingId), eq(schema.onboardingTask.gives, kind), eq(schema.onboardingTask.state, "done")))
    .orderBy(desc(schema.onboardingTask.doneAt))
    .limit(1);
  const line = and(eq(possession.personId, ob.personId), eq(possession.kind, kind));
  if (!done) {
    await tx.delete(possession).where(and(line, eq(possession.onboardingId, onboardingId)));
    return;
  }
  const values = { has: true, note: done.note, givenOn: churchDate(done.at!), onboardingId, updatedBy: done.by ?? actorUserId, updatedAt: new Date() };
  await tx
    .insert(possession)
    .values({ id: uuidv7(), personId: ob.personId, kind, label: null, ...values })
    .onConflictDoUpdate({
      target: [possession.personId, possession.kind],
      targetWhere: sql`${possession.kind} <> 'other'`,
      set: values,
      setWhere: sql`${possession.onboardingId} = ${onboardingId} or not ${possession.has}`,
    });
}

/** Once the account is named, the staff portal step is done: nobody ticks it. */
export async function tickPortalStepTx(tx: Tx, onboardingId: string): Promise<void> {
  const [ob] = await tx.select({ personId: schema.onboarding.staffUserId, status: schema.onboarding.status }).from(schema.onboarding).where(eq(schema.onboarding.id, onboardingId));
  if (!ob?.personId || ob.status !== "active") return;
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "done", doneAt: now, doneBy: null, updatedAt: now })
    .where(and(eq(schema.onboardingTask.onboardingId, onboardingId), eq(schema.onboardingTask.gives, PORTAL), eq(schema.onboardingTask.state, "open")));
}

/** Takes the record back off the account it was on: the steps still hold it, and the added lines wait again. */
async function untieTx(tx: Tx, onboardingId: string): Promise<void> {
  const added = await tx
    .select()
    .from(possession)
    .where(and(eq(possession.onboardingId, onboardingId), eq(possession.kind, OTHER)));
  if (added.length > 0) {
    await tx.insert(schema.onboardingExtra).values(added.map((l) => ({ id: l.id, onboardingId, label: l.label!, note: l.note, givenOn: l.givenOn ?? churchDate(l.updatedAt), addedBy: l.updatedBy })));
  }
  await tx.delete(possession).where(eq(possession.onboardingId, onboardingId));
  // Only the tick that ticked itself; one a person made stays.
  await tx
    .update(schema.onboardingTask)
    .set({ state: "open", doneAt: null, updatedAt: new Date() })
    .where(and(eq(schema.onboardingTask.onboardingId, onboardingId), eq(schema.onboardingTask.gives, PORTAL), eq(schema.onboardingTask.state, "done"), isNull(schema.onboardingTask.doneBy)));
}

/** Says which portal account is the new hire's, or none. Saying it again with another corrects a mistake. */
export async function tieAccountTx(tx: Tx, onboardingId: string, userId: string | null, actorUserId: string): Promise<void> {
  await untieTx(tx, onboardingId);
  await tx.update(schema.onboarding).set({ staffUserId: userId, updatedAt: new Date() }).where(eq(schema.onboarding.id, onboardingId));
  if (!userId) return;
  const given = await tx
    .selectDistinct({ kind: schema.onboardingTask.gives })
    .from(schema.onboardingTask)
    .where(and(eq(schema.onboardingTask.onboardingId, onboardingId), isNotNull(schema.onboardingTask.gives), ne(schema.onboardingTask.gives, PORTAL)));
  for (const { kind } of given) await syncGivenTx(tx, onboardingId, kind!, actorUserId);
  const waiting = await tx.delete(schema.onboardingExtra).where(eq(schema.onboardingExtra.onboardingId, onboardingId)).returning();
  if (waiting.length > 0) {
    await tx.insert(possession).values(waiting.map((l) => ({ id: l.id, personId: userId, kind: OTHER as typeof OTHER, label: l.label, has: true, note: l.note, givenOn: l.givenOn, onboardingId, updatedBy: l.addedBy })));
  }
  await tickPortalStepTx(tx, onboardingId);
}

export type AddedLine = { id: string; label: string; note: string | null; givenOn: string | null; byName: string | null };

/** The added lines, wherever they are now. */
export async function addedLinesTx(tx: Tx, onboardingId: string): Promise<AddedLine[]> {
  const waiting = await tx
    .select({ id: schema.onboardingExtra.id, label: schema.onboardingExtra.label, note: schema.onboardingExtra.note, givenOn: schema.onboardingExtra.givenOn, byName: user.name })
    .from(schema.onboardingExtra)
    .innerJoin(user, eq(user.id, schema.onboardingExtra.addedBy))
    .where(eq(schema.onboardingExtra.onboardingId, onboardingId))
    .orderBy(asc(schema.onboardingExtra.id));
  const tied = await tx
    .select({ id: possession.id, label: possession.label, note: possession.note, givenOn: possession.givenOn, byName: user.name })
    .from(possession)
    .innerJoin(user, eq(user.id, possession.updatedBy))
    .where(and(eq(possession.onboardingId, onboardingId), eq(possession.kind, OTHER)))
    .orderBy(asc(possession.id));
  return [...waiting, ...tied.map((l) => ({ ...l, label: l.label! }))];
}

/** "Add something else": onto the named account, or waiting with the onboarding. */
export async function addLineTx(tx: Tx, onboardingId: string, actorUserId: string, label: string, note: string | null): Promise<void> {
  const [ob] = await tx.select({ personId: schema.onboarding.staffUserId }).from(schema.onboarding).where(eq(schema.onboarding.id, onboardingId));
  const givenOn = churchDate(new Date());
  if (ob?.personId) await tx.insert(possession).values({ id: uuidv7(), personId: ob.personId, kind: OTHER, label, has: true, note, givenOn, onboardingId, updatedBy: actorUserId });
  else await tx.insert(schema.onboardingExtra).values({ id: uuidv7(), onboardingId, label, note, givenOn, addedBy: actorUserId });
}

/** Takes back a line added by mistake. */
export async function removeLineTx(tx: Tx, onboardingId: string, lineId: string): Promise<boolean> {
  const waiting = await tx.delete(schema.onboardingExtra).where(and(eq(schema.onboardingExtra.onboardingId, onboardingId), eq(schema.onboardingExtra.id, lineId))).returning({ id: schema.onboardingExtra.id });
  const tied = await tx.delete(possession).where(and(eq(possession.onboardingId, onboardingId), eq(possession.id, lineId), eq(possession.kind, OTHER))).returning({ id: possession.id });
  return waiting.length + tied.length > 0;
}
