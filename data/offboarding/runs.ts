// Starting an offboarding and changing its head. Each `…Tx` takes an open transaction and checks no permission.

import { and, asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import type { Tx } from "@/data/platform/db";
import { jobHoldersTx } from "./jobs";
import { OTHER, possessionKinds, type PossessionKind } from "./possession-kinds";
import { offboarding, offboardingTask } from "./run-schema";
import type { StartInput } from "./run-input";
import { possession } from "./schema";
import { isJob } from "./step-kinds";
import { listStepsTx } from "./steps";

export type Offboarding = typeof offboarding.$inferSelect;

export const RUN_GONE = "This offboarding isn't available. Reload the page.";
export const ALREADY_LEAVING = "Their offboarding has already been started.";
export const PAST_DAY = "Choose today or a later day.";
export const RUNNER_GONE = "Choose an active staff member, not the person leaving.";

export async function assertRunnerTx(tx: Tx, runnerId: string, personId: string): Promise<void> {
  const [found] = await tx.select({ active: user.active }).from(user).where(eq(user.id, runnerId));
  if (!found?.active || runnerId === personId) throw new HiringInputError("invalid_input", RUNNER_GONE, { runnerId: RUNNER_GONE });
}

/** Still under way: not ended, and something on it is neither done nor "Not needed". */
export async function hasOpenRunTx(tx: Tx, personId: string): Promise<boolean> {
  const rows = await tx.execute(sql`
    select 1 from offboarding o
    where o.person_id = ${personId} and o.ended_at is null
      and exists (select 1 from offboarding_task t where t.offboarding_id = o.id and t.done_at is null and t.skipped_at is null
        and t.mark is distinct from 'portal_access' and t.mark is distinct from 'receipts' and t.mark is distinct from 'leftovers')
    limit 1`);
  return rows.rows.length > 0;
}

/** The record with the unticked things saved as "they don't have one". */
async function saveUntickedTx(tx: Tx, actorUserId: string, personId: string, has: readonly PossessionKind[]): Promise<void> {
  for (const kind of possessionKinds.filter((k) => !has.includes(k))) {
    const values = { has: false, note: null, givenOn: null, updatedBy: actorUserId, updatedAt: new Date() };
    await tx
      .insert(possession)
      .values({ id: uuidv7(), personId, kind, label: null, ...values })
      .onConflictDoUpdate({ target: [possession.personId, possession.kind], targetWhere: sql`${possession.kind} <> 'other'`, set: values });
  }
}

/**
 * Copies the list for one person, leaving out the steps for things they don't have. A job is given to whoever holds it
 * now. Two people starting one at once: the second waits for the first, then is refused.
 */
export async function startRunTx(tx: Tx, actorUserId: string, input: StartInput, today: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`offboarding:${input.personId}`}, 0))`);
  const [person] = await tx.select({ id: user.id }).from(user).where(eq(user.id, input.personId));
  if (!person || input.personId === actorUserId) throw new HiringInputError("invalid_input", "Choose who is leaving.", { personId: "Choose who is leaving." });
  await assertRunnerTx(tx, input.runnerId, input.personId);
  if (input.lastDay < today) throw new HiringInputError("invalid_input", PAST_DAY, { lastDay: PAST_DAY });
  if (await hasOpenRunTx(tx, input.personId)) throw new HiringInputError("conflict", ALREADY_LEAVING);

  await saveUntickedTx(tx, actorUserId, input.personId, input.has);
  const id = uuidv7();
  await tx.insert(offboarding).values({ id, personId: input.personId, runnerId: input.runnerId, lastDay: input.lastDay, startedOn: today, sameDay: input.lastDay === today, createdBy: actorUserId });

  const holders = await jobHoldersTx(tx);
  const steps = (await listStepsTx(tx)).filter((s) => !s.takesBack || input.has.includes(s.takesBack));
  const others = await tx
    .select({ id: possession.id, label: possession.label })
    .from(possession)
    .where(and(eq(possession.personId, input.personId), eq(possession.kind, OTHER), eq(possession.has, true)))
    .orderBy(asc(possession.id));
  const copies = steps.map((s) => ({
    part: s.part,
    position: s.position,
    title: s.title,
    details: s.details,
    who: s.who,
    whoUserId: isJob(s.who) ? (holders.get(s.who) ?? null) : s.whoUserId,
    takesBack: s.takesBack,
    possessionId: null as string | null,
    mark: s.mark,
  }));
  // A line added by hand is collected too, by the office, after the other things.
  const last = Math.max(0, ...copies.filter((c) => c.part === "collect").map((c) => c.position));
  for (const [n, line] of others.entries()) {
    copies.push({ part: "collect", position: last + n + 1, title: line.label!, details: null, who: "office", whoUserId: holders.get("office") ?? null, takesBack: null, possessionId: line.id, mark: null });
  }
  await tx.insert(offboardingTask).values(copies.map((c) => ({ id: uuidv7(), offboardingId: id, ...c })));
  return id;
}
