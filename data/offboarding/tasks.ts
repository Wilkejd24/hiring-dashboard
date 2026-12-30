// Changes to one offboarding's own steps, and what ticking one does to the record. No permission is checked here.

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import type { Tx } from "@/data/platform/db";
import { jobHoldersTx } from "./jobs";
import { offboardingTask } from "./run-schema";
import type { Offboarding } from "./runs";
import { possession } from "./schema";
import type { StepInput } from "./step-input";
import { isJob, isPortalStep, type StepPart } from "./step-kinds";
import { PORTAL_STEP, STAFF_GONE, STEP_GONE } from "./steps";

export const TICKS_ITSELF = "This step ticks itself.";

export type Task = typeof offboardingTask.$inferSelect;

export async function taskTx(tx: Tx, run: Offboarding, taskId: string): Promise<Task> {
  const [task] = await tx.select().from(offboardingTask).where(and(eq(offboardingTask.id, taskId), eq(offboardingTask.offboardingId, run.id))).for("no key update");
  if (!task) throw new HiringInputError("not_found", STEP_GONE);
  return task;
}

const save = (tx: Tx, id: string, values: Partial<Task>) => tx.update(offboardingTask).set(values).where(eq(offboardingTask.id, id));

/**
 * Takes the thing off their record when it is back: at once for a thing collected, and otherwise when no other step of
 * this offboarding still takes it back. True when the record changed.
 */
async function takeBackTx(tx: Tx, userId: string, run: Offboarding, task: Task): Promise<boolean> {
  if (!task.possessionId && !task.takesBack) return false;
  if (task.part !== "collect") {
    const [more] = await tx
      .select({ id: offboardingTask.id })
      .from(offboardingTask)
      .where(and(eq(offboardingTask.offboardingId, run.id), eq(offboardingTask.takesBack, task.takesBack!), ne(offboardingTask.id, task.id), isNull(offboardingTask.doneAt), isNull(offboardingTask.skippedAt)))
      .limit(1);
    if (more) return false;
  }
  const which = task.possessionId ? eq(possession.id, task.possessionId) : and(eq(possession.personId, run.personId), eq(possession.kind, task.takesBack!));
  const changed = await tx.update(possession).set({ has: false, updatedBy: userId, updatedAt: new Date() }).where(and(which, eq(possession.has, true))).returning({ id: possession.id });
  return changed.length > 0;
}

/** Ticks or unticks one step. False when it was already so. */
export async function tickTx(tx: Tx, userId: string, run: Offboarding, task: Task, done: boolean): Promise<boolean> {
  if (isPortalStep(task.mark)) throw new HiringInputError("invalid_input", TICKS_ITSELF);
  if (task.skippedAt) throw new HiringInputError("conflict", STEP_GONE);
  if (done === (task.doneAt !== null)) return false;
  if (done) {
    await save(tx, task.id, { doneAt: new Date(), doneBy: userId, tookBack: await takeBackTx(tx, userId, run, task) });
    return true;
  }
  if (task.tookBack) {
    const which = task.possessionId ? eq(possession.id, task.possessionId) : and(eq(possession.personId, run.personId), eq(possession.kind, task.takesBack!));
    await tx.update(possession).set({ has: true, updatedBy: userId, updatedAt: new Date() }).where(which);
  }
  await save(tx, task.id, { doneAt: null, doneBy: null, tookBack: false });
  return true;
}

/** "Not needed", and back again. No reason is asked: one could say why someone left. */
export async function skipTx(tx: Tx, userId: string, task: Task, skipped: boolean): Promise<boolean> {
  if (skipped === (task.skippedAt !== null)) return false;
  if (skipped && task.doneAt) throw new HiringInputError("conflict", "This step is already done.");
  await save(tx, task.id, skipped ? { skippedAt: new Date(), skippedBy: userId } : { skippedAt: null, skippedBy: null });
  return true;
}

/** "They didn't have one": said on the record, and every step still open that takes it back is not needed. */
export async function hadNoneTx(tx: Tx, userId: string, run: Offboarding, task: Task): Promise<void> {
  if (!task.takesBack) throw new HiringInputError("invalid_input", STEP_GONE);
  const values = { has: false, note: null, givenOn: null, updatedBy: userId, updatedAt: new Date() };
  await tx
    .insert(possession)
    .values({ id: uuidv7(), personId: run.personId, kind: task.takesBack, label: null, ...values })
    .onConflictDoUpdate({ target: [possession.personId, possession.kind], targetWhere: sql`${possession.kind} <> 'other'`, set: values });
  await tx
    .update(offboardingTask)
    .set({ skippedAt: new Date(), skippedBy: userId })
    .where(and(eq(offboardingTask.offboardingId, run.id), eq(offboardingTask.takesBack, task.takesBack), isNull(offboardingTask.doneAt), isNull(offboardingTask.skippedAt)));
}

async function stepValuesTx(tx: Tx, input: StepInput, kept: Task | null) {
  const holders = await jobHoldersTx(tx);
  const whoUserId = isJob(input.who) ? (kept?.who === input.who ? kept.whoUserId : (holders.get(input.who) ?? null)) : input.whoUserId;
  if (input.who === "user" && whoUserId !== kept?.whoUserId) {
    const [found] = await tx.select({ active: user.active }).from(user).where(eq(user.id, whoUserId!));
    if (!found?.active) throw new HiringInputError("invalid_input", STAFF_GONE, { whoUserId: STAFF_GONE });
  }
  return { title: input.title, details: input.details, who: input.who, whoUserId, takesBack: input.takesBack };
}

export async function addTaskTx(tx: Tx, run: Offboarding, part: StepPart, input: StepInput): Promise<string> {
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${offboardingTask.position}), 0) + 1` })
    .from(offboardingTask)
    .where(and(eq(offboardingTask.offboardingId, run.id), eq(offboardingTask.part, part)));
  const id = uuidv7();
  await tx.insert(offboardingTask).values({ id, offboardingId: run.id, part, position: Number(next), ...(await stepValuesTx(tx, input, null)) });
  return id;
}

export async function editTaskTx(tx: Tx, task: Task, input: StepInput): Promise<void> {
  if (isPortalStep(task.mark)) throw new HiringInputError("invalid_input", PORTAL_STEP);
  await save(tx, task.id, await stepValuesTx(tx, input, task));
}
