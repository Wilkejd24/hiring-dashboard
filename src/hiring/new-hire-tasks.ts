import { and, asc, eq, isNull } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { NotPermittedError } from "@/src/core/errors";
import { document } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { attachDocumentTx, type StoredFile } from "./documents";
import { HiringInputError } from "./errors";
import { nothingToRead, TASK_NOT_READY } from "./hire-page-model";
import { appendHistoryTx } from "./history";
import { openDetails, parseNewHireDetails, sealDetails, DETAILS_KEY_VERSION, type NewHireDetails } from "./new-hire-details-seal";
import { ONBOARDING_NOT_ACTIVE, TASK_NOT_OPEN, type TaskState } from "./onboarding-model";
import type { HireTaskKind } from "./onboarding-template-model";
import * as schema from "./schema";
import { addDays } from "./start-date";

/**
 * Epic 8 story 8.6: the new hire's own tasks (E08-REQ-40..46). Each operation takes an open transaction and checks no
 * permission: the new hire reaches them through `src/access/new-hire-tasks.ts` behind the applicant cookie, which
 * gives the application id (INV-8); staff read through `submissionsTx`. A task is looked up by id *and* application,
 * so another hire's task id is simply not found. Nothing here writes a detail value to history, audit or a log (INV-9).
 */

/** E08-REQ-42, D13: the new hire may correct their details until this many days after the start date. */
export const DETAILS_CORRECTION_DAYS = 30;

export const TASK_GONE = "This task isn't available. Reload the page.";
export const WRONG_TASK_KIND = "This task works a different way. Reload the page.";
export const DETAILS_CLOSED = "The time to change your details has passed. Ask the church to update them.";
export const CONFIRM_REQUIRED = "Tick the box to say you have read it.";

export const taskIdSchema = z.uuid();

type Locked = {
  onboardingId: string;
  applicationId: string;
  startDate: string;
  task: typeof schema.onboardingTask.$inferSelect;
};

/**
 * The new-hire task `taskId` of this application's active onboarding, with the onboarding row locked. Null when the
 * task is unknown or belongs to another application or to staff (INV-8). Refuses a cancelled or unstarted onboarding.
 */
async function lockHireTaskTx(tx: Tx, applicationId: string, taskId: string): Promise<Locked | null> {
  if (!applicationIdSchema.safeParse(applicationId).success || !taskIdSchema.safeParse(taskId).success) return null;
  const [row] = await tx
    .select({
      onboardingId: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      status: schema.onboarding.status,
      outcome: schema.application.outcome,
    })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .where(and(eq(schema.onboardingTask.id, taskId), eq(schema.onboarding.applicationId, applicationId), eq(schema.onboardingTask.assigneeKind, "new_hire")))
    .for("update", { of: schema.onboarding });
  if (!row) return null;
  if (row.outcome !== "hired" || row.status !== "active") throw new NotPermittedError("onboarding_not_active", ONBOARDING_NOT_ACTIVE);
  const [task] = await tx.select().from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  return task ? { onboardingId: row.onboardingId, applicationId: row.applicationId, startDate: row.startDate, task } : null;
}

function requireKind(task: Locked["task"], kind: HireTaskKind) {
  if (task.hireTaskKind !== kind) throw new NotPermittedError("wrong_task_kind", WRONG_TASK_KIND);
}

/** A removed copy of the file counts as no file, as on the hire's page. */
async function requireSomethingToRead(tx: Tx, task: Locked["task"]) {
  const [file] = task.companyFileId
    ? await tx.select({ id: schema.companyFile.id }).from(schema.companyFile).where(and(eq(schema.companyFile.id, task.companyFileId), isNull(schema.companyFile.removedAt)))
    : [];
  if (nothingToRead({ kind: task.hireTaskKind, hasFile: Boolean(file), details: task.details })) throw new NotPermittedError("task_not_ready", TASK_NOT_READY);
}

/** The new hire finished their own task: Done with a time and no `done_by` (AD-E8 data model), one history row. */
async function completeTx(tx: Tx, locked: Locked, extra: Partial<typeof schema.onboardingTask.$inferInsert> = {}) {
  const now = new Date();
  await tx
    .update(schema.onboardingTask)
    .set({ state: "done", doneAt: now, doneBy: null, updatedAt: now, ...extra })
    .where(eq(schema.onboardingTask.id, locked.task.id));
  await appendHistoryTx(tx, { applicationId: locked.applicationId, actorUserId: null, kind: "onboarding_task_done", subjectId: locked.task.id });
}

export type HireTaskDone = { applicationId: string; onboardingId: string; taskId: string; kind: HireTaskKind; corrected: boolean };

const done = (l: Locked, kind: HireTaskKind, corrected = false): HireTaskDone => ({
  applicationId: l.applicationId,
  onboardingId: l.onboardingId,
  taskId: l.task.id,
  kind,
  corrected,
});

function requireOpen(task: Locked["task"]) {
  if (task.state !== "open") throw new NotPermittedError("task_not_open", TASK_NOT_OPEN);
}

/** E08-REQ-40: ticks "I have read this" on a Read and acknowledge task. Records the time; the task becomes Done. */
export async function acknowledgeTx(tx: Tx, applicationId: string, taskId: string, confirmed: unknown): Promise<HireTaskDone | null> {
  const locked = await lockHireTaskTx(tx, applicationId, taskId);
  if (!locked) return null;
  requireKind(locked.task, "acknowledge");
  requireOpen(locked.task);
  await requireSomethingToRead(tx, locked.task);
  if (confirmed !== true) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { confirm: CONFIRM_REQUIRED });
  const now = new Date();
  await completeTx(tx, locked, { acknowledgedAt: now, doneAt: now });
  return done(locked, "acknowledge");
}

/** E08-REQ-45: ticks a Just do it task; it becomes Done. */
export async function tickTx(tx: Tx, applicationId: string, taskId: string): Promise<HireTaskDone | null> {
  const locked = await lockHireTaskTx(tx, applicationId, taskId);
  if (!locked) return null;
  requireKind(locked.task, "tick");
  requireOpen(locked.task);
  await completeTx(tx, locked);
  return done(locked, "tick");
}

/**
 * E08-REQ-41: attaches a stored, already checked file to the application as its document (the same rules and
 * records as any document) and marks the Upload task Done. The caller deletes the stored object when this fails.
 */
export async function uploadTx(tx: Tx, applicationId: string, taskId: string, file: StoredFile): Promise<HireTaskDone | null> {
  const locked = await lockHireTaskTx(tx, applicationId, taskId);
  if (!locked) return null;
  requireKind(locked.task, "upload");
  requireOpen(locked.task);
  const attached = await attachDocumentTx(tx, { ...file, applicationId, actorUserId: null });
  if (!attached) return null;
  await completeTx(tx, locked, { documentId: file.documentId });
  return done(locked, "upload");
}

/** The last day the new hire may still correct their details (start date + 30, church time). */
export const detailsDeadline = (startDate: string) => addDays(startDate, DETAILS_CORRECTION_DAYS);

/**
 * E08-REQ-42, 43: stores the D12 fields sealed (AD-E8-4) and marks the task Done; a later submission replaces them
 * until the correction window closes. Only the D12 fields are read from `input`; anything else is dropped. Field
 * messages name the field, never a value.
 */
export async function saveDetailsTx(
  tx: Tx,
  applicationId: string,
  taskId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<HireTaskDone | null> {
  const locked = await lockHireTaskTx(tx, applicationId, taskId);
  if (!locked) return null;
  requireKind(locked.task, "details");
  const correcting = locked.task.state === "done";
  if (locked.task.state === "skipped") throw new NotPermittedError("task_not_open", TASK_NOT_OPEN);
  if (churchDate(now) > detailsDeadline(locked.startDate)) throw new NotPermittedError("details_closed", DETAILS_CLOSED);
  const parsed = parseNewHireDetails(input);
  if (!parsed.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", parsed.errors);
  const sealed = await sealDetails(parsed.details, locked.onboardingId);
  await tx
    .insert(schema.newHireDetails)
    .values({ onboardingId: locked.onboardingId, sealed, keyVersion: DETAILS_KEY_VERSION, submittedAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: schema.newHireDetails.onboardingId, set: { sealed, keyVersion: DETAILS_KEY_VERSION, updatedAt: now } });
  if (correcting) {
    await appendHistoryTx(tx, { applicationId, actorUserId: null, kind: "onboarding_details_corrected", subjectId: taskId });
    await tx.update(schema.onboardingTask).set({ updatedAt: now }).where(eq(schema.onboardingTask.id, taskId));
  } else {
    await completeTx(tx, locked);
  }
  return done(locked, "details", correcting);
}

/** What the new hire sees of one of their tasks (never another person's data). */
export type HireTaskView = {
  id: string;
  title: string;
  details: string | null;
  kind: HireTaskKind;
  state: TaskState;
  dueDate: string;
  doneAt: Date | null;
  /** The file to read, for a Read and acknowledge task. */
  file: { fileName: string } | null;
  /** Open, but there is nothing to read yet (no file, no instructions): it can't be ticked. */
  notReady: boolean;
  /** The uploaded file's name, once an Upload task is done. */
  uploadedFileName: string | null;
  /** Details only: the fields may still be corrected. */
  canCorrect: boolean;
};

/** The new hire's tasks of the application's active onboarding, in due-date order. Empty when there is no active onboarding. */
export async function hireTasksTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<HireTaskView[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select({
      task: schema.onboardingTask,
      startDate: schema.onboarding.startDate,
      fileName: schema.companyFile.fileName,
      uploadedName: document.fileName,
    })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .leftJoin(schema.companyFile, and(eq(schema.companyFile.id, schema.onboardingTask.companyFileId), isNull(schema.companyFile.removedAt)))
    .leftJoin(document, and(eq(document.id, schema.onboardingTask.documentId), isNull(document.removedAt)))
    .where(
      and(
        eq(schema.onboarding.applicationId, applicationId),
        eq(schema.onboarding.status, "active"),
        eq(schema.application.outcome, "hired"),
        eq(schema.onboardingTask.assigneeKind, "new_hire"),
      ),
    )
    .orderBy(asc(schema.onboardingTask.dueDate), asc(schema.onboardingTask.position));
  const today = churchDate(now);
  return rows
    .filter((r) => r.task.hireTaskKind !== null && r.task.state !== "skipped")
    .map((r) => ({
      id: r.task.id,
      title: r.task.title,
      details: r.task.details,
      kind: r.task.hireTaskKind as HireTaskKind,
      state: r.task.state as TaskState,
      dueDate: r.task.dueDate,
      doneAt: r.task.doneAt,
      file: r.task.hireTaskKind === "acknowledge" && r.fileName ? { fileName: r.fileName } : null,
      notReady: r.task.state === "open" && nothingToRead({ kind: r.task.hireTaskKind, hasFile: r.fileName !== null, details: r.task.details }),
      uploadedFileName: r.uploadedName,
      canCorrect: r.task.hireTaskKind === "details" && today <= detailsDeadline(r.startDate),
    }));
}

/** One of the new hire's tasks for its own screen, or null when it isn't theirs. */
export async function hireTaskTx(tx: Tx, applicationId: string, taskId: string, now?: Date): Promise<HireTaskView | null> {
  if (!taskIdSchema.safeParse(taskId).success) return null;
  return (await hireTasksTx(tx, applicationId, now)).find((t) => t.id === taskId) ?? null;
}

/** The new hire's own details, for prefilling their form. Null when none saved (or they don't open). */
export async function ownDetailsTx(tx: Tx, applicationId: string): Promise<NewHireDetails | null> {
  return detailsOf(tx, applicationId);
}

async function detailsOf(tx: Tx, applicationId: string): Promise<NewHireDetails | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ onboardingId: schema.onboarding.id, sealed: schema.newHireDetails.sealed })
    .from(schema.newHireDetails)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.newHireDetails.onboardingId))
    .where(eq(schema.onboarding.applicationId, applicationId));
  return row ? openDetails(row.sealed, row.onboardingId) : null;
}

/** The company file of one of the new hire's Read and acknowledge tasks, for the file route. */
export async function taskCompanyFileTx(tx: Tx, applicationId: string, taskId: string) {
  if (!applicationIdSchema.safeParse(applicationId).success || !taskIdSchema.safeParse(taskId).success) return null;
  const [row] = await tx
    .select({
      onboardingId: schema.onboarding.id,
      storageKey: schema.companyFile.storageKey,
      fileName: schema.companyFile.fileName,
      mediaType: schema.companyFile.mediaType,
    })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.companyFile, eq(schema.companyFile.id, schema.onboardingTask.companyFileId))
    .where(
      and(
        eq(schema.onboardingTask.id, taskId),
        eq(schema.onboarding.applicationId, applicationId),
        eq(schema.onboarding.status, "active"),
        eq(schema.application.outcome, "hired"),
        eq(schema.onboardingTask.hireTaskKind, "acknowledge"),
        isNull(schema.companyFile.removedAt),
      ),
    );
  return row ?? null;
}

/** What staff with `onboarding.manage` see of the new hire's submissions (E08-REQ-44). */
export type Submissions = {
  onboardingId: string;
  details: { submittedAt: Date; updatedAt: Date; values: NewHireDetails | null } | null;
  acknowledged: { taskId: string; acknowledgedAt: Date }[];
  uploads: { taskId: string; documentId: string; fileName: string }[];
};

/** E08-REQ-44: the submissions of one application's onboarding, details opened. The caller has checked `onboarding.manage` and records the read. */
export async function submissionsTx(tx: Tx, applicationId: string): Promise<Submissions | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [ob] = await tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId));
  if (!ob) return null;
  const [row] = await tx
    .select({ sealed: schema.newHireDetails.sealed, submittedAt: schema.newHireDetails.submittedAt, updatedAt: schema.newHireDetails.updatedAt })
    .from(schema.newHireDetails)
    .where(eq(schema.newHireDetails.onboardingId, ob.id));
  const tasks = await tx
    .select({ id: schema.onboardingTask.id, acknowledgedAt: schema.onboardingTask.acknowledgedAt, documentId: schema.onboardingTask.documentId, fileName: document.fileName })
    .from(schema.onboardingTask)
    .leftJoin(document, and(eq(document.id, schema.onboardingTask.documentId), isNull(document.removedAt)))
    .where(eq(schema.onboardingTask.onboardingId, ob.id))
    .orderBy(asc(schema.onboardingTask.position));
  return {
    onboardingId: ob.id,
    details: row ? { submittedAt: row.submittedAt, updatedAt: row.updatedAt, values: await openDetails(row.sealed, ob.id) } : null,
    acknowledged: tasks.filter((t) => t.acknowledgedAt).map((t) => ({ taskId: t.id, acknowledgedAt: t.acknowledgedAt as Date })),
    uploads: tasks.filter((t) => t.documentId && t.fileName).map((t) => ({ taskId: t.id, documentId: t.documentId as string, fileName: t.fileName as string })),
  };
}

/** True when `taskId` is an open Upload task of this application's active onboarding: checked before a file is stored (nothing locked, nothing written). */
export async function uploadAllowedTx(tx: Tx, applicationId: string, taskId: string): Promise<boolean> {
  if (!applicationIdSchema.safeParse(applicationId).success || !taskIdSchema.safeParse(taskId).success) return false;
  const [row] = await tx
    .select({ id: schema.onboardingTask.id })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .where(
      and(
        eq(schema.onboardingTask.id, taskId),
        eq(schema.onboardingTask.state, "open"),
        eq(schema.onboardingTask.assigneeKind, "new_hire"),
        eq(schema.onboardingTask.hireTaskKind, "upload"),
        eq(schema.onboarding.applicationId, applicationId),
        eq(schema.onboarding.status, "active"),
        eq(schema.application.outcome, "hired"),
      ),
    );
  return Boolean(row);
}
