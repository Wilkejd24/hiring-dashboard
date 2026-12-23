import { and, asc, count, eq, isNull, ne, sql, inArray } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { user } from "@/src/core/schema";
import { CANDIDATE_VIEWERS } from "@/src/identity/permissions";
import type { DocumentMediaType } from "@/src/core/document-types";
import type { Tx } from "@/src/platform/db";
import { HiringInputError } from "./errors";
import {
  ASSIGNEE_GONE,
  compareTemplateTasks,
  DUPLICATE_ONBOARDING_TEMPLATE_NAME,
  FILE_GONE,
  TASK_GONE,
  TEMPLATE_CHANGED,
  TEMPLATE_RETIRED,
  TEMPLATE_GONE,
  type AssigneeKind,
  type HireTaskKind,
  type TemplateTaskInput,
} from "./onboarding-template-model";
import * as schema from "./schema";

/**
 * Keeping the onboarding checklist templates (Epic 8, story 8.3, E08-REQ-14..21,
 * AD-E8-3). Each `…Tx` operation takes an open transaction and checks no
 * permission: callers reach them through `src/access/onboarding-templates.ts`.
 * Templates are never deleted (E08-REQ-15); a retired one is not offered when
 * starting onboarding (E08-REQ-21). Starting onboarding copies tasks, so no
 * edit or retirement here changes a copy already made.
 */

export const onboardingTemplateIdSchema = z.uuid();
export const onboardingTaskIdSchema = z.uuid();

export type TemplateSummary = {
  id: string;
  name: string;
  retiredAt: Date | null;
  updatedAt: Date;
  taskCount: number;
  /** "Read and acknowledge" tasks with no file attached yet. */
  needsFileCount: number;
};

export type TemplateTaskItem = {
  id: string;
  position: number;
  title: string;
  details: string | null;
  assigneeKind: AssigneeKind;
  assigneeUserId: string | null;
  /** The named staff member's name, for display (a deactivated one keeps their name). */
  assigneeName: string | null;
  assigneeActive: boolean | null;
  /** The named person has lost hiring access, so the task can't be saved with them (story 19.1). */
  assigneeNoAccess: boolean;
  dueDay: number;
  onlyIfMinors: boolean;
  hireTaskKind: HireTaskKind | null;
  file: { id: string; fileName: string; mediaType: DocumentMediaType; byteSize: number } | null;
};

export type TemplateDetail = Omit<TemplateSummary, "taskCount" | "needsFileCount"> & { tasks: TemplateTaskItem[] };

export type AssignableUser = { id: string; name: string };

const summaryColumns = {
  id: schema.onboardingTemplate.id,
  name: schema.onboardingTemplate.name,
  retiredAt: schema.onboardingTemplate.retiredAt,
  updatedAt: schema.onboardingTemplate.updatedAt,
};

const duplicateName = () => new HiringInputError("invalid_input", DUPLICATE_ONBOARDING_TEMPLATE_NAME, { name: DUPLICATE_ONBOARDING_TEMPLATE_NAME });

/** Every template with its task counts: active ones first by name, then retired ones by name. */
export async function listTemplatesTx(tx: Tx): Promise<TemplateSummary[]> {
  const rows = await tx.select(summaryColumns).from(schema.onboardingTemplate).orderBy(asc(sql`lower(${schema.onboardingTemplate.name})`));
  const counts = await tx
    .select({
      templateId: schema.onboardingTemplateTask.templateId,
      tasks: count(),
      needsFile: sql<number>`count(*) filter (where ${schema.onboardingTemplateTask.hireTaskKind} = 'acknowledge' and ${schema.onboardingTemplateTask.companyFileId} is null)`,
    })
    .from(schema.onboardingTemplateTask)
    .groupBy(schema.onboardingTemplateTask.templateId);
  const byTemplate = new Map(counts.map((c) => [c.templateId, c]));
  const all = rows.map((r) => ({ ...r, taskCount: byTemplate.get(r.id)?.tasks ?? 0, needsFileCount: Number(byTemplate.get(r.id)?.needsFile ?? 0) }));
  return [...all.filter((t) => !t.retiredAt), ...all.filter((t) => t.retiredAt)];
}

/**
 * E08-REQ-21: the templates Start onboarding may offer (story 8.4): active
 * ones only, by name. A retired template is never in this list.
 */
export async function listActiveTemplatesTx(tx: Tx): Promise<{ id: string; name: string }[]> {
  return tx
    .select({ id: schema.onboardingTemplate.id, name: schema.onboardingTemplate.name })
    .from(schema.onboardingTemplate)
    .where(isNull(schema.onboardingTemplate.retiredAt))
    .orderBy(asc(sql`lower(${schema.onboardingTemplate.name})`));
}

/** The staff a task may be assigned to by name: active users who may view candidates (E08-OQ-1, D14; story 19.1). */
export async function listAssignableUsersTx(tx: Tx): Promise<AssignableUser[]> {
  return tx.select({ id: user.id, name: user.name }).from(user).where(and(eq(user.active, true), inArray(user.appRole, CANDIDATE_VIEWERS))).orderBy(asc(sql`lower(${user.name})`), asc(user.id));
}

async function templateRowTx(tx: Tx, id: string, lock = false) {
  if (!onboardingTemplateIdSchema.safeParse(id).success) return null;
  const query = tx.select(summaryColumns).from(schema.onboardingTemplate).where(eq(schema.onboardingTemplate.id, id));
  const [row] = lock ? await query.for("update") : await query;
  return row ?? null;
}

/** One template with its tasks in the order a copy gets them: due day, then the order the user set (E08-REQ-19). */
export async function getTemplateTx(tx: Tx, id: string): Promise<TemplateDetail | null> {
  const row = await templateRowTx(tx, id);
  if (!row) return null;
  const tasks = await tx
    .select({
      id: schema.onboardingTemplateTask.id,
      position: schema.onboardingTemplateTask.position,
      title: schema.onboardingTemplateTask.title,
      details: schema.onboardingTemplateTask.details,
      assigneeKind: schema.onboardingTemplateTask.assigneeKind,
      assigneeUserId: schema.onboardingTemplateTask.assigneeUserId,
      assigneeName: user.name,
      assigneeActive: user.active,
      assigneeRole: user.appRole,
      dueDay: schema.onboardingTemplateTask.dueDay,
      onlyIfMinors: schema.onboardingTemplateTask.onlyIfMinors,
      hireTaskKind: schema.onboardingTemplateTask.hireTaskKind,
      fileId: schema.companyFile.id,
      fileName: schema.companyFile.fileName,
      fileMediaType: schema.companyFile.mediaType,
      fileByteSize: schema.companyFile.byteSize,
    })
    .from(schema.onboardingTemplateTask)
    .leftJoin(user, eq(user.id, schema.onboardingTemplateTask.assigneeUserId))
    .leftJoin(schema.companyFile, eq(schema.companyFile.id, schema.onboardingTemplateTask.companyFileId))
    .where(eq(schema.onboardingTemplateTask.templateId, id));
  const items: TemplateTaskItem[] = tasks.map((t) => ({
    id: t.id,
    position: t.position,
    title: t.title,
    details: t.details,
    assigneeKind: t.assigneeKind,
    assigneeUserId: t.assigneeUserId,
    assigneeName: t.assigneeName,
    assigneeActive: t.assigneeActive,
    assigneeNoAccess: t.assigneeRole !== null && !CANDIDATE_VIEWERS.includes(t.assigneeRole),
    dueDay: t.dueDay,
    onlyIfMinors: t.onlyIfMinors,
    hireTaskKind: t.hireTaskKind,
    file: t.fileId ? { id: t.fileId, fileName: t.fileName!, mediaType: t.fileMediaType!, byteSize: t.fileByteSize! } : null,
  }));
  items.sort((a, b) => compareTemplateTasks(a, b) || a.id.localeCompare(b.id));
  return { ...row, tasks: items };
}

/**
 * Two editors: a save carries the `updatedAt` (ISO) the editor opened; under
 * the row lock, a template changed since then is refused. Omitted: no check.
 */
function assertUnchangedSince(current: { updatedAt: Date }, expectedUpdatedAt: string | undefined): void {
  if (expectedUpdatedAt !== undefined && current.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new HiringInputError("invalid_input", TEMPLATE_CHANGED);
  }
}

/** A name another template already has, whatever its case; retired ones count. The unique index catches a race. */
async function assertNameFreeTx(tx: Tx, name: string, exceptId?: string): Promise<void> {
  const sameName = sql`lower(${schema.onboardingTemplate.name}) = lower(${name})`;
  const [taken] = await tx
    .select({ id: schema.onboardingTemplate.id })
    .from(schema.onboardingTemplate)
    .where(exceptId ? and(sameName, ne(schema.onboardingTemplate.id, exceptId)) : sameName);
  if (taken) throw duplicateName();
}

export type CreatedTemplate = { id: string; taskCount: number; copiedFrom: string | null };

/**
 * E08-REQ-15: adds an active template. With `copyFromId` it starts as a copy of
 * that template's tasks (files shared, not duplicated); otherwise it is empty.
 */
export async function createTemplateTx(tx: Tx, userId: string, name: string, copyFromId: string | null): Promise<CreatedTemplate> {
  await assertNameFreeTx(tx, name);
  let source: TemplateDetail | null = null;
  if (copyFromId) {
    source = await getTemplateTx(tx, copyFromId);
    if (!source) throw new HiringInputError("not_found", TEMPLATE_GONE);
  }
  const now = new Date();
  const id = uuidv7();
  await tx.insert(schema.onboardingTemplate).values({ id, name, createdBy: userId, updatedBy: userId, createdAt: now, updatedAt: now });
  if (source && source.tasks.length > 0) {
    await tx.insert(schema.onboardingTemplateTask).values(
      source.tasks.map((t, i) => ({
        id: uuidv7(),
        templateId: id,
        position: i + 1,
        title: t.title,
        details: t.details,
        assigneeKind: t.assigneeKind,
        assigneeUserId: t.assigneeUserId,
        dueDay: t.dueDay,
        onlyIfMinors: t.onlyIfMinors,
        hireTaskKind: t.hireTaskKind,
        companyFileId: t.file?.id ?? null,
      })),
    );
  }
  return { id, taskCount: source?.tasks.length ?? 0, copiedFrom: source?.id ?? null };
}

export type TemplateChange = { template: { id: string; name: string; retiredAt: Date | null; updatedAt: Date }; changed: boolean };

/** E08-REQ-15: renames a template. The same name returns it unchanged. Null when unknown. */
export async function renameTemplateTx(tx: Tx, id: string, userId: string, name: string, expectedUpdatedAt?: string): Promise<TemplateChange | null> {
  const current = await templateRowTx(tx, id, true);
  if (!current) return null;
  assertUnchangedSince(current, expectedUpdatedAt);
  if (current.name === name) return { template: current, changed: false };
  await assertNameFreeTx(tx, name, id);
  const [row] = await tx
    .update(schema.onboardingTemplate)
    .set({ name, updatedBy: userId, updatedAt: new Date() })
    .where(eq(schema.onboardingTemplate.id, id))
    .returning(summaryColumns);
  return { template: row, changed: true };
}

/** E08-REQ-15, 21: retires or restores a template. Asking for the state it already has returns it unchanged. Null when unknown. */
export async function setTemplateRetiredTx(tx: Tx, id: string, userId: string, retired: boolean, expectedUpdatedAt?: string): Promise<TemplateChange | null> {
  const current = await templateRowTx(tx, id, true);
  if (!current) return null;
  assertUnchangedSince(current, expectedUpdatedAt);
  if ((current.retiredAt !== null) === retired) return { template: current, changed: false };
  const now = new Date();
  const [row] = await tx
    .update(schema.onboardingTemplate)
    .set({ retiredAt: retired ? now : null, updatedBy: userId, updatedAt: now })
    .where(eq(schema.onboardingTemplate.id, id))
    .returning(summaryColumns);
  return { template: row, changed: true };
}

async function touchTemplateTx(tx: Tx, id: string, userId: string): Promise<void> {
  await tx.update(schema.onboardingTemplate).set({ updatedBy: userId, updatedAt: new Date() }).where(eq(schema.onboardingTemplate.id, id));
}

/** The task's references must exist: a named assignee is an active user, a file is a stored company file. */
async function assertReferencesTx(tx: Tx, input: TemplateTaskInput, current?: { assigneeUserId: string | null }): Promise<void> {
  // A named staff member who has since left may stay on a task being edited; a new choice must be active.
  // One who has lost hiring access may not stay (story 19.1).
  if (input.assigneeUserId) {
    const [u] = await tx.select({ active: user.active, appRole: user.appRole }).from(user).where(eq(user.id, input.assigneeUserId));
    const kept = input.assigneeUserId === current?.assigneeUserId;
    if (!u || !CANDIDATE_VIEWERS.includes(u.appRole) || (!u.active && !kept)) throw new HiringInputError("invalid_input", ASSIGNEE_GONE, { assigneeUserId: ASSIGNEE_GONE });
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
 * A file uploaded in the task dialog and then not attached (the dialog was cancelled, or another file was chosen):
 * marked removed when nothing uses it. Used or unknown files are left alone. The object is kept, as for any removed file.
 */
export async function discardCompanyFileTx(tx: Tx, fileId: string): Promise<void> {
  if (!z.uuid().safeParse(fileId).success) return;
  await releaseFileIfUnusedTx(tx, fileId);
}

/** Marks a company file removed when no template task uses it any more (the object is kept). */
async function releaseFileIfUnusedTx(tx: Tx, fileId: string | null): Promise<void> {
  if (!fileId) return;
  const [{ uses }] = await tx.select({ uses: count() }).from(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.companyFileId, fileId));
  const [{ copies }] = await tx.select({ copies: count() }).from(schema.onboardingTask).where(eq(schema.onboardingTask.companyFileId, fileId));
  if (uses === 0 && copies === 0) await tx.update(schema.companyFile).set({ removedAt: new Date() }).where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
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

export type NewCompanyFile = { id: string; storageKey: string; fileName: string; mediaType: DocumentMediaType; byteSize: number };

/** The object key for a company file: no names in keys (AD-16). */
export function companyFileKeyFor(fileId: string): string {
  return `company/${fileId}`;
}

/** E08-REQ-18: records a stored company file. */
export async function addCompanyFileTx(tx: Tx, userId: string, file: NewCompanyFile): Promise<void> {
  await tx.insert(schema.companyFile).values({
    id: file.id,
    storageKey: file.storageKey,
    fileName: file.fileName,
    mediaType: file.mediaType,
    byteSize: file.byteSize,
    createdBy: userId,
    createdAt: new Date(),
  });
}

export { TASK_GONE, TEMPLATE_GONE };

/** A company file a template task still uses (so a removed one is not served), for the staff link. */
export async function companyFileForOpenTx(tx: Tx, fileId: string): Promise<{ storageKey: string; fileName: string; mediaType: DocumentMediaType } | null> {
  if (!z.uuid().safeParse(fileId).success) return null;
  const [row] = await tx
    .select({ storageKey: schema.companyFile.storageKey, fileName: schema.companyFile.fileName, mediaType: schema.companyFile.mediaType })
    .from(schema.companyFile)
    .where(and(eq(schema.companyFile.id, fileId), isNull(schema.companyFile.removedAt)));
  return row ?? null;
}
