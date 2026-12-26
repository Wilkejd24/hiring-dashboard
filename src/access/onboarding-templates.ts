import { v7 as uuidv7 } from "uuid";
import { checkDocumentFile, contentTypeFor, type DocumentMediaType } from "@/src/core/document-types";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { fieldErrors, isUniqueViolation } from "@/src/core/errors";
import { addCompanyFileTx, companyFileKeyFor, companyFileForOpenTx, discardCompanyFileTx } from "@/src/hiring/company-files";
import {
  addTaskTx,
  moveTaskTx,
  removeTaskTx,
  updateTaskTx,
  type TaskChange,
} from "@/src/hiring/onboarding-template-tasks";
import {
  createTemplateTx,
  getTemplateTx,
  listActiveTemplatesTx,
  listAssignableUsersTx,
  listTemplatesTx,
  onboardingTaskIdSchema,
  onboardingTemplateIdSchema,
  renameTemplateTx,
  setTemplateRetiredTx,
  type AssignableUser,
  type CreatedTemplate,
  type TemplateChange,
  type TemplateDetail,
  type TemplateSummary,
} from "@/src/hiring/onboarding-templates";
import { DUPLICATE_ONBOARDING_TEMPLATE_NAME, onboardingTemplateNameSchema, TASK_GONE, TEMPLATE_GONE, templateTaskSchema } from "@/src/hiring/onboarding-template-model";
import { goodToKnowSchema, goodToKnowTx, saveGoodToKnowTx, type GoodToKnow } from "@/src/hiring/hire-page";
import { getDb, type Tx } from "@/src/platform/db";
import { getFileStore, type FileStore } from "@/src/platform/files";
import { withAccess, assertAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Onboarding checklist templates through the data access layer (Epic 8, story
 * 8.3, E08-REQ-14..21, 54, INV-9). Every function needs `onboarding.manage`
 * (hiring manager, admin); an interviewer's attempt is refused and recorded.
 * Events `onboarding.template.created`, `.updated`, `.retired`, `.restored` on
 * the template and `onboarding.company_file.added` on the file carry ids, enum
 * values and counts only: never a name, title, details or file name (INV-9).
 * Reads are church content, not applicant data: the permission is checked (a
 * refusal is recorded and thrown) and a read records no allowed event, as the
 * message templates do.
 */

export type { AssignableUser, TemplateDetail, TemplateSummary };

const PERMISSION = "onboarding.manage" as const;
const STORAGE_FAILED = "Upload failed. File storage didn't accept the file, so nothing was saved. Try again in a few minutes.";

/** Every template with its task counts, active first then retired (E08-REQ-15). */
export async function listOnboardingTemplates(actor: Actor | null): Promise<TemplateSummary[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.template.listed", record: { type: "onboarding_template" } });
  return getDb().transaction((tx) => listTemplatesTx(tx));
}

/** E08-REQ-21: the templates Start onboarding offers: active ones only. */
export async function listActiveOnboardingTemplates(actor: Actor | null): Promise<{ id: string; name: string }[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.template.listed", record: { type: "onboarding_template" } });
  return getDb().transaction((tx) => listActiveTemplatesTx(tx));
}

/** One template with its tasks, or null when unknown. */
export async function getOnboardingTemplate(actor: Actor | null, id: string): Promise<TemplateDetail | null> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.template.read", record: { type: "onboarding_template", id } });
  return getDb().transaction((tx) => getTemplateTx(tx, id));
}

/** The staff a task may be assigned to by name: active users. */
export async function listAssignableUsers(actor: Actor | null): Promise<AssignableUser[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.template.listed", record: { type: "onboarding_template" } });
  return getDb().transaction((tx) => listAssignableUsersTx(tx));
}

const invalid = <T>(error: Parameters<typeof fieldErrors>[0]) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** Two saves of one name at once: the unique index refuses the second with the same answer. */
function templateResult<T>(error: unknown): ActionResult<T> {
  if (isUniqueViolation(error)) return fail("invalid_input", DUPLICATE_ONBOARDING_TEMPLATE_NAME, { name: DUPLICATE_ONBOARDING_TEMPLATE_NAME });
  return hiringResult(error);
}

type Saved = { id: string; updatedAt: string };
const saved = (t: { id: string; updatedAt: Date }): Saved => ({ id: t.id, updatedAt: t.updatedAt.toISOString() });

/**
 * E08-REQ-15: adds an active template, empty or as a copy of `copyFromId`'s
 * tasks. Event `onboarding.template.created` with the task count.
 */
export async function createOnboardingTemplate(actor: Actor | null, input: { name: unknown; copyFromId?: string | null }): Promise<ActionResult<{ id: string; taskCount: number }>> {
  const refused = await permissionFirst<{ id: string; taskCount: number }>(actor, PERMISSION, "onboarding.template.created", { type: "onboarding_template" });
  if (refused) return refused;
  const parsed = onboardingTemplateNameSchema.safeParse({ name: input.name });
  if (!parsed.success) return invalid(parsed.error);
  const copyFromId = input.copyFromId ?? null;
  if (copyFromId !== null && !onboardingTemplateIdSchema.safeParse(copyFromId).success) return fail("not_found", TEMPLATE_GONE);
  try {
    const created = await withAccess<CreatedTemplate>(
      actor,
      {
        permission: PERMISSION,
        action: "onboarding.template.created",
        record: { type: "onboarding_template", id: (c) => c.id },
        details: (c) => ({ taskCount: c.taskCount, copied: c.copiedFrom !== null, ...(c.copiedFrom ? { copiedFromId: c.copiedFrom } : {}) }),
      },
      (tx, a) => createTemplateTx(tx, a.userId, parsed.data.name, copyFromId),
    );
    return ok({ id: created.id, taskCount: created.taskCount });
  } catch (error) {
    return templateResult(error);
  }
}

async function changeTemplate(
  actor: Actor | null,
  id: string,
  action: string,
  change: string,
  run: (tx: Tx, userId: string) => Promise<TemplateChange | null>,
): Promise<ActionResult<Saved>> {
  if (!onboardingTemplateIdSchema.safeParse(id).success) return fail("not_found", TEMPLATE_GONE);
  try {
    let unchanged: TemplateChange["template"] | null = null;
    const changed = await withAccess<TemplateChange["template"] | null>(
      actor,
      { permission: PERMISSION, action, record: { type: "onboarding_template", id }, details: { change } },
      async (tx, a) => {
        const result = await run(tx, a.userId);
        if (!result) return null;
        if (!result.changed) {
          unchanged = result.template;
          return null;
        }
        return result.template;
      },
    );
    const template = changed ?? unchanged;
    return template ? ok(saved(template)) : fail("not_found", TEMPLATE_GONE);
  } catch (error) {
    return templateResult(error);
  }
}

/**
 * E08-REQ-15: renames a template. Event `onboarding.template.updated`
 * (`change: "renamed"`); the same name returns ok with no event.
 * `expectedUpdatedAt` (ISO, from when the editor opened): a template changed
 * since then is refused.
 */
export async function renameOnboardingTemplate(actor: Actor | null, id: string, name: unknown, expectedUpdatedAt?: string): Promise<ActionResult<Saved>> {
  const refused = await permissionFirst<Saved>(actor, PERMISSION, "onboarding.template.updated", { type: "onboarding_template", id });
  if (refused) return refused;
  const parsed = onboardingTemplateNameSchema.safeParse({ name });
  if (!parsed.success) return invalid(parsed.error);
  return changeTemplate(actor, id, "onboarding.template.updated", "renamed", (tx, userId) => renameTemplateTx(tx, id, userId, parsed.data.name, expectedUpdatedAt));
}

/** E08-REQ-15, 21: no longer offered when starting onboarding. Event `onboarding.template.retired`; already retired: ok, no event. */
export async function retireOnboardingTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<Saved>> {
  const refused = await permissionFirst<Saved>(actor, PERMISSION, "onboarding.template.retired", { type: "onboarding_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "onboarding.template.retired", "retired", (tx, userId) => setTemplateRetiredTx(tx, id, userId, true, expectedUpdatedAt));
}

/** E08-REQ-15: offered again. Event `onboarding.template.restored`; already active: ok, no event. */
export async function restoreOnboardingTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<Saved>> {
  const refused = await permissionFirst<Saved>(actor, PERMISSION, "onboarding.template.restored", { type: "onboarding_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "onboarding.template.restored", "restored", (tx, userId) => setTemplateRetiredTx(tx, id, userId, false, expectedUpdatedAt));
}

type TaskChangeKind = "task_added" | "task_updated" | "task_removed" | "task_moved";
type TaskResult = { templateId: string; taskId: string; moved: boolean };

/**
 * Runs a task change in one transaction with its event. A move that changes
 * nothing (the task is already at the edge of its due day) returns ok with
 * `moved: false` and records nothing. Null from `run`: the template or task is unknown.
 */
async function changeTask(
  actor: Actor | null,
  change: TaskChangeKind,
  run: (tx: Tx, userId: string) => Promise<(TaskChange & { moved?: boolean }) | null>,
): Promise<ActionResult<TaskResult>> {
  try {
    let unchanged: TaskResult | null = null;
    const changed = await withAccess<TaskChange | null>(
      actor,
      {
        permission: PERMISSION,
        action: "onboarding.template.updated",
        record: { type: "onboarding_template", id: (r) => r.templateId },
        details: (r) => ({ change, taskId: r.taskId }),
      },
      async (tx, a) => {
        const r = await run(tx, a.userId);
        if (!r) return null;
        if (r.moved === false) {
          unchanged = { templateId: r.templateId, taskId: r.taskId, moved: false };
          return null;
        }
        return r;
      },
    );
    if (changed) return ok({ templateId: changed.templateId, taskId: changed.taskId, moved: true });
    return unchanged ? ok(unchanged) : fail("not_found", change === "task_added" ? TEMPLATE_GONE : TASK_GONE);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E08-REQ-16, 17: adds a task. Event `onboarding.template.updated` (`change: "task_added"`). */
export async function addOnboardingTask(actor: Actor | null, templateId: string, input: unknown): Promise<ActionResult<TaskResult>> {
  const refused = await permissionFirst<TaskResult>(actor, PERMISSION, "onboarding.template.updated", { type: "onboarding_template", id: templateId });
  if (refused) return refused;
  const parsed = templateTaskSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!onboardingTemplateIdSchema.safeParse(templateId).success) return fail("not_found", TEMPLATE_GONE);
  return changeTask(actor, "task_added", (tx, userId) => addTaskTx(tx, templateId, userId, parsed.data));
}

/** E08-REQ-16, 17: changes a task. Event `onboarding.template.updated` (`change: "task_updated"`). */
export async function updateOnboardingTask(actor: Actor | null, taskId: string, input: unknown, expectedUpdatedAt?: string): Promise<ActionResult<TaskResult>> {
  const refused = await permissionFirst<TaskResult>(actor, PERMISSION, "onboarding.template.updated", { type: "onboarding_task", id: taskId });
  if (refused) return refused;
  const parsed = templateTaskSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!onboardingTaskIdSchema.safeParse(taskId).success) return fail("not_found", TASK_GONE);
  return changeTask(actor, "task_updated", (tx, userId) => updateTaskTx(tx, taskId, userId, parsed.data, expectedUpdatedAt));
}

/** Removes a task from a template. Event `onboarding.template.updated` (`change: "task_removed"`). */
export async function removeOnboardingTask(actor: Actor | null, taskId: string): Promise<ActionResult<TaskResult>> {
  const refused = await permissionFirst<TaskResult>(actor, PERMISSION, "onboarding.template.updated", { type: "onboarding_task", id: taskId });
  if (refused) return refused;
  if (!onboardingTaskIdSchema.safeParse(taskId).success) return fail("not_found", TASK_GONE);
  return changeTask(actor, "task_removed", (tx, userId) => removeTaskTx(tx, taskId, userId));
}

/** E08-REQ-19: moves a task up or down among the tasks of its due day. Event `onboarding.template.updated` (`change: "task_moved"`). */
export async function moveOnboardingTask(actor: Actor | null, taskId: string, direction: "up" | "down"): Promise<ActionResult<TaskResult>> {
  const refused = await permissionFirst<TaskResult>(actor, PERMISSION, "onboarding.template.updated", { type: "onboarding_task", id: taskId });
  if (refused) return refused;
  if (!onboardingTaskIdSchema.safeParse(taskId).success) return fail("not_found", TASK_GONE);
  if (direction !== "up" && direction !== "down") return fail("invalid_input", "Choose up or down.");
  return changeTask(actor, "task_moved", (tx, userId) => moveTaskTx(tx, taskId, userId, direction));
}

export type StoredCompanyFile = { id: string; fileName: string; mediaType: DocumentMediaType; byteSize: number };

/** The upload route's permission check, before it reads the body, so a refused request is recorded unread. */
export async function checkCompanyFileAccess(actor: Actor | null): Promise<ActionResult<never> | null> {
  return permissionFirst<never>(actor, PERMISSION, "onboarding.company_file.added", { type: "company_file" });
}

/**
 * E08-REQ-18: stores a file for a template task with the document rules of
 * `src/core/document-types.ts` (types and the 25 MB limit). It is a company
 * file, not an applicant document. Order: permission → validate → store → one
 * transaction (row + `onboarding.company_file.added` with the media type and
 * size, never the name). A failed transaction deletes the stored object.
 */
export async function addCompanyFile(actor: Actor | null, file: { name: string; bytes: Uint8Array }): Promise<ActionResult<StoredCompanyFile>> {
  const refused = await checkCompanyFileAccess(actor);
  if (refused) return refused;
  const check = checkDocumentFile(file.name, file.bytes.byteLength, file.bytes);
  if (!check.ok) return fail("file_refused", check.message, { file: check.message }, { reason: check.reason });

  const id = uuidv7();
  const storageKey = companyFileKeyFor(id);
  let store: FileStore;
  try {
    store = getFileStore();
    await store.put(storageKey, file.bytes, { contentType: contentTypeFor(check.mediaType), size: file.bytes.byteLength });
  } catch (error) {
    console.error("onboarding.company_file.store_failed", errorFields(error));
    return fail("storage_failed", STORAGE_FAILED);
  }
  const stored: StoredCompanyFile = { id, fileName: check.fileName, mediaType: check.mediaType, byteSize: file.bytes.byteLength };
  try {
    await withAccess(
      actor,
      {
        permission: PERMISSION,
        action: "onboarding.company_file.added",
        record: { type: "company_file", id },
        details: { mediaType: stored.mediaType, sizeBytes: stored.byteSize },
      },
      async (tx, a) => {
        await addCompanyFileTx(tx, a.userId, { id, storageKey, fileName: stored.fileName, mediaType: stored.mediaType, byteSize: stored.byteSize });
        return stored;
      },
    );
    return ok(stored);
  } catch (error) {
    try {
      await store.delete(storageKey);
    } catch (deleteError) {
      console.error("onboarding.company_file.orphan_delete_failed", errorFields(deleteError));
    }
    return hiringResult(error);
  }
}

/**
 * Lets go of a file uploaded for a task dialog that did not attach it. Needs `onboarding.manage`; a file a task uses
 * is left alone. No event: the upload recorded `onboarding.company_file.added`, and nothing readable changes.
 */
export async function discardCompanyFile(actor: Actor | null, fileId: string): Promise<ActionResult<{ discarded: true }>> {
  const refused = await permissionFirst<{ discarded: true }>(actor, PERMISSION, "onboarding.company_file.discarded", { type: "company_file", id: fileId });
  if (refused) return refused;
  try {
    await getDb().transaction((tx) => discardCompanyFileTx(tx, fileId));
    return ok({ discarded: true });
  } catch (error) {
    return hiringResult(error);
  }
}

/** A company file's bytes for staff who manage onboarding (the template editor's file link). Null when unknown or removed. */
export async function openCompanyFile(actor: Actor | null, fileId: string): Promise<{ body: ReadableStream<Uint8Array>; fileName: string; contentType: string; size: number } | null> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.company_file.opened", record: { type: "company_file", id: fileId } });
  const row = await getDb().transaction((tx) => companyFileForOpenTx(tx, fileId));
  if (!row) return null;
  try {
    const stored = await getFileStore().get(row.storageKey);
    return stored ? { body: stored.body, fileName: row.fileName, contentType: row.mediaType, size: stored.size } : null;
  } catch (error) {
    console.error("onboarding.company_file.open_failed", errorFields(error));
    return null;
  }
}

// Good to know (story 20.1) -------------------------------------------------------------------------------------------

/** The questions and answers on every new hire's page. */
export async function getGoodToKnow(actor: Actor | null): Promise<GoodToKnow> {
  await assertAccess(actor, { permission: PERMISSION, action: "onboarding.good_to_know.read", record: { type: "onboarding_good_to_know" } });
  return getDb().transaction((tx) => goodToKnowTx(tx));
}

/** Replaces the whole list. Event `onboarding.good_to_know.saved` with the count only, never the text. */
export async function saveGoodToKnow(actor: Actor | null, input: unknown): Promise<ActionResult<{ saved: true }>> {
  const action = "onboarding.good_to_know.saved";
  const record = { type: "onboarding_good_to_know" };
  const refused = await permissionFirst<{ saved: true }>(actor, PERMISSION, action, record);
  if (refused) return refused;
  const parsed = goodToKnowSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await withAccess<{ itemCount: number }>(actor, { permission: PERMISSION, action, record, details: (r) => ({ itemCount: r.itemCount }) }, (tx, a) =>
      saveGoodToKnowTx(tx, a.userId, parsed.data),
    );
    return ok({ saved: true as const });
  } catch (error) {
    return hiringResult(error);
  }
}
