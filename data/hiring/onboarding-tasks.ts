// Changes the tasks on one person's checklist: add, edit, skip and mark done.

import { and, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { user } from "@/data/core/schema";
import { NotPermittedError } from "@/data/core/errors";
import { ASSIGNEE_GONE, FILE_GONE } from "./onboarding-template-model";
import { TASK_NOT_OPEN, TASK_NOT_YOURS } from "./onboarding-model";
import { discardCompanyFileTx } from "./company-files";
import { syncGivenTx } from "./onboarding-given";
import * as schema from "./schema";
import type { ChecklistTaskInput } from "./onboarding-task-input";
import { lockByApplication, requireActive, lockByTask } from "./onboarding-lock";

async function assertAssignee(tx: Tx, input: ChecklistTaskInput) {
  if (input.assigneeKind !== "user" || !input.assigneeUserId) return;
  // Any active person, Staff included (story 20.3): they are shown this task and no more of hiring.
  const [u] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, input.assigneeUserId), eq(user.active, true)));
  if (!u) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { assigneeUserId: ASSIGNEE_GONE });
}

export type TaskChange = { applicationId: string; roleId: string; onboardingId: string; taskId: string; change: "added" | "edited" | "reassigned" | "done" | "skipped" | "reopened" };

async function assertFile(tx: Tx, fileId: string | null) {
  if (!fileId) return;
  const [file] = await tx.select({ id: schema.companyFile.id }).from(schema.companyFile).where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
  if (!file) throw new HiringInputError("invalid_input", FILE_GONE, { companyFileId: FILE_GONE });
}

/** E08-REQ-25: adds a task to this person's checklist only. */
export async function addTaskTx(tx: Tx, applicationId: string, _actorUserId: string, input: ChecklistTaskInput): Promise<TaskChange | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  requireActive(ob);
  await assertAssignee(tx, input);
  const companyFileId = input.hireTaskKind === "acknowledge" ? (input.companyFileId ?? null) : null;
  await assertFile(tx, companyFileId);
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${schema.onboardingTask.position}), -1) + 1` })
    .from(schema.onboardingTask)
    .where(eq(schema.onboardingTask.onboardingId, ob.id));
  const id = uuidv7();
  await tx.insert(schema.onboardingTask).values({
    id,
    onboardingId: ob.id,
    position: Number(next),
    title: input.title,
    details: input.details,
    assigneeKind: input.assigneeKind,
    assigneeUserId: input.assigneeUserId,
    hireTaskKind: input.hireTaskKind,
    companyFileId,
    dueDate: input.dueDate,
  });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId: id, change: "added" };
}

/** E08-REQ-25: edits or reassigns an Open task on this person's checklist; the template is untouched. */
export async function editTaskTx(tx: Tx, taskId: string, _actorUserId: string, input: ChecklistTaskInput): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  await assertAssignee(tx, input);
  // The attached file only makes sense for "Read and acknowledge".
  const companyFileId = input.hireTaskKind !== "acknowledge" ? null : input.companyFileId === undefined ? task.companyFileId : input.companyFileId;
  if (companyFileId !== task.companyFileId) await assertFile(tx, companyFileId);
  const reassigned = task.assigneeKind !== input.assigneeKind || task.assigneeUserId !== input.assigneeUserId;
  await tx
    .update(schema.onboardingTask)
    .set({
      title: input.title,
      details: input.details,
      assigneeKind: input.assigneeKind,
      assigneeUserId: input.assigneeUserId,
      hireTaskKind: input.hireTaskKind,
      companyFileId,
      gives: input.assigneeKind === "new_hire" ? null : task.gives,
      dueDate: input.dueDate,
      updatedAt: new Date(),
    })
    .where(eq(schema.onboardingTask.id, taskId));
  // A file that was replaced or taken off is let go when nothing else uses it.
  if (task.companyFileId && task.companyFileId !== companyFileId) await discardCompanyFileTx(tx, task.companyFileId);
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: reassigned ? "reassigned" : "edited" };
}

/**
 * E08-REQ-25, 26: skips (removes) an Open task with a reason. The row stays, as Skipped, with who, when and why
 * (history carries the task id and the reason, never the title).
 */
export async function skipTaskTx(tx: Tx, taskId: string, actorUserId: string, reason: string): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "skipped", skipReason: reason, skippedAt: now, skippedBy: actorUserId, updatedAt: now })
    .where(eq(schema.onboardingTask.id, taskId));
  await appendHistoryTx(tx, { applicationId: ob.applicationId, actorUserId, kind: "onboarding_task_skipped", fromValue: null, toValue: null, reason, subjectId: taskId });
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: "skipped" };
}

/**
 * E08-REQ-26, 27: marks an Open task Done, with who and when. A staff task: its assignee or a user who manages
 * onboarding (`canManage`). A New hire task: only a user who manages onboarding, and only with a note ("done on
 * paper"); the new hire's own submission (story 8.6) writes its own `done_at` with no `done_by`.
 */
export async function markTaskDoneTx(tx: Tx, taskId: string, actorUserId: string, canManage: boolean, note: string | null, givenNote: string | null = null): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "open") throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  const isAssignee = task.assigneeKind === "user" && task.assigneeUserId === actorUserId;
  if (!canManage && !isAssignee) throw new NotPermittedError("task_not_yours", TASK_NOT_YOURS);
  if (task.assigneeKind === "new_hire" && !note) {
    throw new HiringInputError("invalid_input", "Check the highlighted fields.", { note: "Say why you are marking it done for them, for example: done on paper." });
  }
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "done", doneAt: now, doneBy: actorUserId, doneNote: task.assigneeKind === "new_hire" ? note : null, givenNote: task.gives ? givenNote : null, updatedAt: now })
    .where(eq(schema.onboardingTask.id, taskId));
  if (task.gives) await syncGivenTx(tx, ob.id, task.gives, actorUserId);
  await appendHistoryTx(tx, { applicationId: ob.applicationId, actorUserId, kind: "onboarding_task_done", fromValue: null, toValue: null, reason: task.assigneeKind === "new_hire" ? note : null, subjectId: taskId });
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: "done" };
}

/**
 * Story 26.10: unticking a step that gives something takes it back off the record. Who may tick it may untick it.
 * The staff portal step that ticked itself stays ticked: naming another account is what changes it.
 */
export async function untickTaskTx(tx: Tx, taskId: string, actorUserId: string, canManage: boolean): Promise<TaskChange | null> {
  const found = await lockByTask(tx, taskId);
  if (!found) return null;
  const { ob, task } = found;
  requireActive(ob);
  if (task.state !== "done" || !task.gives || !task.doneBy) throw new HiringInputError("task_not_open", TASK_NOT_OPEN);
  if (!canManage && !(task.assigneeKind === "user" && task.assigneeUserId === actorUserId)) throw new NotPermittedError("task_not_yours", TASK_NOT_YOURS);
  await tx.update(schema.onboardingTask).set({ state: "open", doneAt: null, doneBy: null, givenNote: null, updatedAt: new Date() }).where(eq(schema.onboardingTask.id, taskId));
  await syncGivenTx(tx, ob.id, task.gives, actorUserId);
  return { applicationId: ob.applicationId, roleId: ob.roleId, onboardingId: ob.id, taskId, change: "reopened" };
}
