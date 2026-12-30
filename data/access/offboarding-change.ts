/**
 * Story 26.4: what Portal admins and whoever runs an offboarding may change on it. One door for all of it: the head is
 * held for the change, anyone else gets "not available", and a try by them is recorded.
 */

import { eq } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { HiringInputError } from "@/data/hiring/errors";
import { lastDaySchema } from "@/data/offboarding/run-input";
import { offboarding } from "@/data/offboarding/run-schema";
import { assertRunnerTx, PAST_DAY, RUN_GONE, type Offboarding } from "@/data/offboarding/runs";
import { stepSchema } from "@/data/offboarding/step-input";
import { stepParts, type StepPart } from "@/data/offboarding/step-kinds";
import { addTaskTx, editTaskTx, hadNoneTx, skipTx, taskTx, tickTx } from "@/data/offboarding/tasks";
import { getDb, type Tx } from "@/data/platform/db";
import type { Actor } from "./index";
import { recordRunTx, runForTx, runViewerTx } from "./offboarding-door";
import { hiringResult } from "./roles";

const UPDATED = "offboarding.updated";
const ENDED_ALREADY = "This offboarding has ended.";

type Change = { action?: string; details: Record<string, unknown> } | null;

/** `run` answers what to record, or null when nothing changed. */
async function change(actor: Actor | null, runId: string, run: (tx: Tx, off: Offboarding, userId: string) => Promise<Change>): Promise<ActionResult<null>> {
  try {
    const found = await getDb().transaction(async (tx) => {
      const viewer = await runViewerTx(tx, actor);
      const off = await runForTx(tx, viewer, runId, true);
      if (!off) return false;
      if (off.endedAt) throw new HiringInputError("conflict", ENDED_ALREADY);
      const made = await run(tx, off, viewer!.userId);
      if (made) await recordRunTx(tx, viewer!.userId, made.action ?? UPDATED, off.id, made.details);
      return true;
    });
    if (found) return ok(null);
  } catch (error) {
    return hiringResult(error);
  }
  if (actor?.kind === "user") await recordRunTx(getDb() as unknown as Tx, actor.userId, UPDATED, z.uuid().safeParse(runId).success ? runId : null, { rule: "not_yours" }, "refused");
  return fail("not_found", RUN_GONE);
}

const known = (id: string) => {
  if (!z.uuid().safeParse(id).success) throw new HiringInputError("not_found", RUN_GONE);
  return id;
};

const onTask = (actor: Actor | null, runId: string, taskId: string, what: string, run: (tx: Tx, off: Offboarding, task: Awaited<ReturnType<typeof taskTx>>, userId: string) => Promise<boolean>) =>
  change(actor, runId, async (tx, off, userId) => {
    const task = await taskTx(tx, off, known(taskId));
    return (await run(tx, off, task, userId)) ? { details: { taskId, change: what } } : null;
  });

export const setOffboardingTick = (actor: Actor | null, runId: string, taskId: string, done: boolean) =>
  onTask(actor, runId, taskId, done ? "done" : "undone", (tx, off, task, userId) => tickTx(tx, userId, off, task, done));

export const setOffboardingSkip = (actor: Actor | null, runId: string, taskId: string, skipped: boolean) =>
  onTask(actor, runId, taskId, skipped ? "not_needed" : "needed", (tx, _off, task, userId) => skipTx(tx, userId, task, skipped));

export const offboardingHadNone = (actor: Actor | null, runId: string, taskId: string) =>
  onTask(actor, runId, taskId, "had_none", async (tx, off, task, userId) => (await hadNoneTx(tx, userId, off, task), true));

function parsedStep(input: unknown) {
  const parsed = stepSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fields = fieldErrors(parsed.error);
  throw new HiringInputError("invalid_input", "Check the highlighted fields.", fields);
}

export const addOffboardingTask = (actor: Actor | null, runId: string, part: StepPart, input: unknown) =>
  change(actor, runId, async (tx, off) => {
    if (!stepParts.includes(part)) throw new HiringInputError("invalid_input", "Choose a part.");
    return { details: { taskId: await addTaskTx(tx, off, part, parsedStep(input)), change: "added" } };
  });

export const editOffboardingTask = (actor: Actor | null, runId: string, taskId: string, input: unknown) =>
  onTask(actor, runId, taskId, "edited", async (tx, _off, task) => (await editTaskTx(tx, task, parsedStep(input)), true));

const save = (tx: Tx, id: string, values: Partial<Offboarding>) => tx.update(offboarding).set(values).where(eq(offboarding.id, id));

/** Moving the day moves the days of the steps still open: they are worked out from it. */
export const setOffboardingLastDay = (actor: Actor | null, runId: string, day: string, now: Date = new Date()) =>
  change(actor, runId, async (tx, off) => {
    const parsed = lastDaySchema.safeParse(day);
    const wrong = !parsed.success ? "Enter the last day." : parsed.data < churchDate(now) ? PAST_DAY : null;
    if (wrong) throw new HiringInputError("invalid_input", wrong, { lastDay: wrong });
    if (parsed.data === off.lastDay) return null;
    await save(tx, off.id, { lastDay: day, sameDay: false });
    return { details: { change: "last_day" } };
  });

export const setOffboardingRunner = (actor: Actor | null, runId: string, runnerId: string) =>
  change(actor, runId, async (tx, off) => {
    await assertRunnerTx(tx, known(runnerId), off.personId);
    if (runnerId === off.runnerId) return null;
    await save(tx, off.id, { runnerId });
    return { details: { change: "runner" } };
  });

/** Who gets their new mail; the email step then says the name. */
export const setOffboardingEmailTo = (actor: Actor | null, runId: string, userId: string | null) =>
  change(actor, runId, async (tx, off) => {
    if (userId) await assertRunnerTx(tx, known(userId), off.personId);
    if (userId === off.emailToId) return null;
    await save(tx, off.id, { emailToId: userId });
    return { details: { change: "email_to" } };
  });

/** "Robin is staying". No reason is asked. */
export const endOffboarding = (actor: Actor | null, runId: string) =>
  change(actor, runId, async (tx, off, userId) => {
    await save(tx, off.id, { endedAt: new Date(), endedBy: userId });
    return { action: "offboarding.ended", details: {} };
  });

/** Story 26.8. It can't be unpressed: they have already seen it. */
export const showOffboardingSteps = (actor: Actor | null, runId: string) =>
  change(actor, runId, async (tx, off, userId) => {
    if (off.shownAt) return null;
    await save(tx, off.id, { shownAt: new Date(), shownBy: userId });
    return { action: "offboarding.steps_shown", details: {} };
  });
