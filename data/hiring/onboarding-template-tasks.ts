// Changes the tasks of an onboarding checklist template: add, edit, remove and reorder.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import {
  ASSIGNEE_GONE,
  compareTemplateTasks,
  FILE_GONE,
  TEMPLATE_RETIRED,
  type TemplateTaskInput,
} from "./onboarding-template-model";
import * as schema from "./schema";
import { templateRowTx, touchTemplateTx, onboardingTaskIdSchema, assertUnchangedSince } from "./onboarding-templates";
import { releaseFileIfUnusedTx } from "./company-files";

/** The task's references must exist: a named assignee is an active user, a file is a stored company file. */
async function assertReferencesTx(tx: Tx, input: TemplateTaskInput, current?: { assigneeUserId: string | null }): Promise<void> {
  // A named staff member who has since left may stay on a task being edited; a new choice must be active.
  if (input.assigneeUserId) {
    const [u] = await tx.select({ active: user.active }).from(user).where(eq(user.id, input.assigneeUserId));
    const kept = input.assigneeUserId === current?.assigneeUserId;
    if (!u || (!u.active && !kept)) throw new HiringInputError("invalid_input", ASSIGNEE_GONE, { assigneeUserId: ASSIGNEE_GONE });
  }
  if (input.companyFileId) {
    const [f] = await tx.select({ id: schema.companyFile.id }).from(schema.companyFile).where(eq(schema.companyFile.id, input.companyFileId));
    if (!f) throw new HiringInputError("invalid_input", FILE_GONE, { companyFileId: FILE_GONE });
    // A file attached again is in use again.
    await tx.update(schema.companyFile).set({ removedAt: null }).where(eq(schema.companyFile.id, input.companyFileId));
  }
}

export type TaskChange = { templateId: string; taskId: string };

/** E08-REQ-16: adds a task at the end of its due day's order. Null when the template is unknown. */
export async function addTaskTx(tx: Tx, templateId: string, userId: string, input: TemplateTaskInput): Promise<TaskChange | null> {
  const template = await templateRowTx(tx, templateId, true);
  if (!template) return null;
  if (template.retiredAt) throw new HiringInputError("invalid_input", TEMPLATE_RETIRED);
  await assertReferencesTx(tx, input);
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${schema.onboardingTemplateTask.position}), 0) + 1` })
    .from(schema.onboardingTemplateTask)
    .where(eq(schema.onboardingTemplateTask.templateId, templateId));
  const taskId = uuidv7();
  await tx.insert(schema.onboardingTemplateTask).values({ id: taskId, templateId, position: Number(next), ...input });
  await touchTemplateTx(tx, templateId, userId);
  return { templateId, taskId };
}

async function taskTx(tx: Tx, taskId: string) {
  if (!onboardingTaskIdSchema.safeParse(taskId).success) return null;
  const [row] = await tx.select().from(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.id, taskId));
  return row ?? null;
}

/** E08-REQ-16: changes a task; `expectedUpdatedAt` (ISO) is the template's `updatedAt` when the editor opened. Null when the task is unknown. */
export async function updateTaskTx(tx: Tx, taskId: string, userId: string, input: TemplateTaskInput, expectedUpdatedAt?: string): Promise<TaskChange | null> {
  const found = await taskTx(tx, taskId);
  if (!found) return null;
  const template = await templateRowTx(tx, found.templateId, true);
  if (!template) return null;
  // Two editors: the template changed since this one opened (a task edited, added, moved or removed) is refused.
  assertUnchangedSince(template, expectedUpdatedAt);
  await assertReferencesTx(tx, input, found);
  await tx.update(schema.onboardingTemplateTask).set(input).where(eq(schema.onboardingTemplateTask.id, taskId));
  await releaseFileIfUnusedTx(tx, found.companyFileId);
  await touchTemplateTx(tx, found.templateId, userId);
  return { templateId: found.templateId, taskId };
}

/** Removes a task from a template. Copies already made are unchanged (AD-E8-3). Null when the task is unknown. */
export async function removeTaskTx(tx: Tx, taskId: string, userId: string): Promise<TaskChange | null> {
  const found = await taskTx(tx, taskId);
  if (!found) return null;
  const template = await templateRowTx(tx, found.templateId, true);
  if (!template) return null;
  await tx.delete(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.id, taskId));
  await releaseFileIfUnusedTx(tx, found.companyFileId);
  await touchTemplateTx(tx, found.templateId, userId);
  return { templateId: found.templateId, taskId };
}

/**
 * E08-REQ-19: moves a task one place up or down among the tasks that share its
 * due day (the order a copy gets them in). At the edge of its due day it stays
 * (`moved: false`). Null when the task is unknown.
 */
export async function moveTaskTx(tx: Tx, taskId: string, userId: string, direction: "up" | "down"): Promise<(TaskChange & { moved: boolean }) | null> {
  const found = await taskTx(tx, taskId);
  if (!found) return null;
  const template = await templateRowTx(tx, found.templateId, true);
  if (!template) return null;
  // Renumber the whole template 1..n in display order first, so equal or gapped positions never matter, then swap.
  const all = await tx
    .select({ id: schema.onboardingTemplateTask.id, position: schema.onboardingTemplateTask.position, dueDay: schema.onboardingTemplateTask.dueDay })
    .from(schema.onboardingTemplateTask)
    .where(eq(schema.onboardingTemplateTask.templateId, found.templateId));
  all.sort((a, b) => compareTemplateTasks(a, b) || a.id.localeCompare(b.id));
  const at = all.findIndex((s) => s.id === taskId);
  const to = direction === "up" ? at - 1 : at + 1;
  if (to < 0 || to >= all.length || all[to].dueDay !== found.dueDay) return { templateId: found.templateId, taskId, moved: false };
  [all[at], all[to]] = [all[to], all[at]];
  for (const [n, row] of all.entries()) {
    await tx.update(schema.onboardingTemplateTask).set({ position: n + 1 }).where(eq(schema.onboardingTemplateTask.id, row.id));
  }
  await touchTemplateTx(tx, found.templateId, userId);
  return { templateId: found.templateId, taskId, moved: true };
}
