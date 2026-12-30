/**
 * Stories 26.4 and 26.8: a person's own steps, on Home and My tasks. It needs no permission, because what it opens is
 * bound to "assigned to me": the step, its details, the leaver's name and last day, and nothing else about the
 * offboarding. The others have nothing until "Show them their steps"; whoever runs it has theirs at once. The person
 * leaving is never given a step (data/offboarding/who).
 */

import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { offboarding, offboardingTask } from "@/data/offboarding/run-schema";
import { isPortalStep } from "@/data/offboarding/step-kinds";
import { taskTx, tickTx } from "@/data/offboarding/tasks";
import { getDb, type Tx } from "@/data/platform/db";
import type { UserActor } from "./index";
import { listMyTasks, type MyTask, type MyTasks } from "./my-tasks";
import { recordRunTx, runViewerTx, type RunViewer } from "./offboarding-door";
import { unfinished } from "./offboarding-open";
import { namesTx, viewRunTx } from "./offboarding-view";
import { hiringResult } from "./roles";

export type OwnStep = {
  id: string;
  title: string;
  details: string | null;
  dueDate: string;
  doneAt: Date | null;
  leaverName: string;
  lastDay: string;
  /** The offboarding's page, for whoever runs it; null for the others. */
  href: string | null;
};

export const OWN_STEP_GONE = "This task isn't available any more. Reload the page.";
const DONE_KEPT_DAYS = 30;
const doneSince = (now: Date) => new Date(now.getTime() - DONE_KEPT_DAYS * 86_400_000);

/**
 * The offboardings under way that may hold a step of this person's to see: those with a step open, or one ticked lately
 * enough to be listed under Done.
 */
function mayHoldMine(userId: string, now: Date) {
  const lately = sql`exists (select 1 from ${offboardingTask} where ${offboardingTask.offboardingId} = ${offboarding.id} and ${offboardingTask.doneAt} >= ${doneSince(now).toISOString()}::timestamptz)`;
  return and(isNull(offboarding.endedAt), ne(offboarding.personId, userId), or(isNotNull(offboarding.shownAt), eq(offboarding.runnerId, userId)), or(unfinished(now), lately));
}

const openRunsTx = (tx: Tx, viewer: RunViewer, now: Date) => tx.select().from(offboarding).where(mayHoldMine(viewer.userId, now));

export async function listOwnSteps(actor: UserActor, now: Date = new Date()): Promise<{ open: OwnStep[]; done: OwnStep[] }> {
  // Nearly always there is none, and Home asks on every visit: one question before the rest.
  const [any] = await getDb().select({ id: offboarding.id }).from(offboarding).where(mayHoldMine(actor.userId, now)).limit(1);
  if (!any) return { open: [], done: [] };
  return getDb().transaction(async (tx) => {
    const viewer = await runViewerTx(tx, actor);
    const runs = viewer ? await openRunsTx(tx, viewer, now) : [];
    const names = runs.length ? await namesTx(tx) : new Map();
    const steps: OwnStep[] = [];
    for (const run of runs) {
      const view = await viewRunTx(tx, viewer!.actor, run, names, now);
      const mine = view.tasks.filter((t) => t.assigneeId === viewer!.userId && !isPortalStep(t.mark) && t.state !== "skipped");
      if (mine.length === 0) continue;
      await recordRunTx(tx, viewer!.userId, "offboarding.own_viewed", run.id, { taskIds: mine.map((t) => t.id) });
      const href = run.runnerId === viewer!.userId ? `/onboarding/leaving/${run.id}` : null;
      for (const t of mine) steps.push({ id: t.id, title: t.title, details: t.details, dueDate: t.due, doneAt: t.doneAt, leaverName: view.person.name, lastDay: run.lastDay, href });
    }
    const since = doneSince(now).getTime();
    return {
      open: steps.filter((s) => !s.doneAt).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      done: steps.filter((s) => s.doneAt && s.doneAt.getTime() >= since).sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()),
    };
  });
}

/** "Mark done" on one's own step. A step that isn't yours answers as one that does not exist. */
export async function completeOwnStep(actor: UserActor, taskId: unknown, now: Date = new Date()): Promise<ActionResult<null>> {
  const id = z.uuid().safeParse(taskId);
  try {
    const done = await getDb().transaction(async (tx) => {
      const viewer = id.success ? await runViewerTx(tx, actor) : null;
      if (!viewer) return false;
      for (const run of await openRunsTx(tx, viewer, now)) {
        const [there] = await tx.select({ id: offboardingTask.id }).from(offboardingTask).where(and(eq(offboardingTask.id, id.data!), eq(offboardingTask.offboardingId, run.id)));
        if (!there) continue;
        await tx.select({ id: offboarding.id }).from(offboarding).where(eq(offboarding.id, run.id)).for("no key update");
        const view = await viewRunTx(tx, viewer.actor, run, await namesTx(tx), now);
        if (view.tasks.find((t) => t.id === id.data)?.assigneeId !== viewer.userId) return false;
        if (await tickTx(tx, viewer.userId, run, await taskTx(tx, run, id.data!), true)) await recordRunTx(tx, viewer.userId, "offboarding.updated", run.id, { taskId: id.data, change: "done" });
        return true;
      }
      return false;
    });
    if (done) return ok(null);
  } catch (error) {
    return hiringResult(error);
  }
  await recordRunTx(getDb() as unknown as Tx, actor.userId, "offboarding.updated", null, { rule: "not_assigned" }, "refused");
  return fail("not_found", OWN_STEP_GONE);
}

const asTask = ({ leaverName, lastDay, ...step }: OwnStep): MyTask => ({ ...step, hireName: leaverName, roleTitle: "", startDate: lastDay, leaving: true });

/**
 * A person's own onboarding tasks with their offboarding steps among them, for Home and My tasks. `onboarding` false
 * leaves the onboarding ones out: a manager's are rows of Today already.
 */
export async function listTasksWithSteps(actor: UserActor, onboarding = true, now: Date = new Date()): Promise<MyTasks> {
  const tasks = onboarding ? await listMyTasks(actor, now) : { open: [], done: [], today: churchDate(now) };
  const steps = await listOwnSteps(actor, now);
  return {
    open: [...tasks.open, ...steps.open.map(asTask)].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    done: [...tasks.done, ...steps.done.map(asTask)].sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()),
    today: tasks.today,
  };
}
