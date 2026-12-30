import * as z from "zod";
import { recordAuditEvent } from "@/data/core/audit";
import { churchDate } from "@/data/core/church-date";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { lockMyTaskTx, myTaskRowsTx } from "@/data/hiring/my-tasks";
import { markTaskDoneTx } from "@/data/hiring/onboarding-tasks";
import { can } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import { getDb, type Tx } from "@/data/platform/db";
import type { UserActor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult } from "./roles";

/**
 * Story 20.3: the one door into onboarding for someone with no part in hiring. It needs no permission, because what it
 * opens is bound to "assigned to me": the signed-in person's own tasks, checked inside the transaction, and nothing
 * else about the hire than name, role title and start date. A task someone else owns answers as one that does not
 * exist. Both calls are recorded with ids only.
 *
 * Someone who may view candidates keeps the limited-role rule here too: this gives them nothing they did not have.
 */

export type MyTask = {
  id: string;
  title: string;
  details: string | null;
  dueDate: string;
  doneAt: Date | null;
  hireName: string;
  roleTitle: string;
  /** For an offboarding step, the last day. */
  startDate: string;
  /** An offboarding step (story 26.8), ticked by its own door. */
  leaving?: true;
  /** Its offboarding's page, for whoever runs it. */
  href?: string | null;
};

export type MyTasks = { open: MyTask[]; done: MyTask[]; today: string };

export const MY_TASK_GONE = "This task isn't available any more. Reload the page.";
const VIEWED = "onboarding.my_tasks_viewed";
const UPDATED = "onboarding.task.updated";

/** The actor's row, read in the transaction; null when they may no longer do anything. */
async function viewerTx(tx: Tx, userId: string) {
  const state = await getActorStateTx(tx, userId);
  if (!state?.active) return null;
  const scope = can(state, "candidate.view") ? await roleScopeTx(tx, { userId, ...state }) : null;
  return { sees: (roleId: string) => !scope || canSee(scope, roleId) };
}

/** The open tasks (soonest due first) and those done in the last 30 days (latest first). Nothing found records nothing. */
export async function listMyTasks(actor: UserActor, now: Date = new Date()): Promise<MyTasks> {
  return getDb().transaction(async (tx) => {
    const viewer = await viewerTx(tx, actor.userId);
    const rows = viewer ? (await myTaskRowsTx(tx, actor.userId, now)).filter((r) => viewer.sees(r.roleId)) : [];
    if (rows.length > 0) {
      await recordAuditEvent(tx, { actorUserId: actor.userId, action: VIEWED, outcome: "allowed", recordType: "onboarding_task", details: { taskIds: rows.map((r) => r.id) } });
    }
    // Named one by one: nothing else a row holds goes on to a page.
    const tasks = rows.map((r) => ({
      state: r.state,
      task: { id: r.id, title: r.title, details: r.details, dueDate: r.dueDate, doneAt: r.doneAt, hireName: r.hireName, roleTitle: r.roleTitle, startDate: r.startDate },
    }));
    return {
      open: tasks.filter((t) => t.state === "open").map((t) => t.task),
      done: tasks.filter((t) => t.state === "done").map((t) => t.task).sort((a, b) => b.doneAt!.getTime() - a.doneAt!.getTime()),
      today: churchDate(now),
    };
  });
}

/** Marks one of the actor's own tasks Done, by the same path and history as the hire's page. No note is asked for. */
export async function completeMyTask(actor: UserActor, taskId: unknown): Promise<ActionResult<{ taskId: string }>> {
  const id = z.uuid().safeParse(taskId);
  try {
    const done = await getDb().transaction(async (tx) => {
      const viewer = id.success ? await viewerTx(tx, actor.userId) : null;
      const task = viewer ? await lockMyTaskTx(tx, id.data!, actor.userId) : null;
      if (!task || !viewer!.sees(task.roleId)) return null;
      const change = await markTaskDoneTx(tx, id.data!, actor.userId, false, null);
      if (!change) return null;
      await recordAuditEvent(tx, {
        actorUserId: actor.userId,
        action: UPDATED,
        outcome: "allowed",
        recordType: "onboarding_task",
        recordId: change.taskId,
        details: { onboardingId: change.onboardingId, taskId: change.taskId, change: change.change },
      });
      return { taskId: change.taskId };
    });
    if (done) return ok(done);
  } catch (error) {
    return hiringResult(error);
  }
  await recordAuditEvent(getDb(), { actorUserId: actor.userId, action: UPDATED, outcome: "refused", recordType: "onboarding_task", recordId: id.success ? id.data : null, details: { rule: "not_assigned" } });
  return fail("not_found", MY_TASK_GONE);
}
