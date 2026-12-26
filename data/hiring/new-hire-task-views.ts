// What the new hire sees of their own tasks, saved details and task files.

import { and, asc, eq, isNull } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { document } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { nothingToRead } from "./hire-page-model";
import { openDetails, type NewHireDetails } from "./new-hire-details-seal";
import { type TaskState } from "./onboarding-model";
import type { HireTaskKind } from "./onboarding-template-model";
import * as schema from "./schema";
import { detailsDeadline, taskIdSchema } from "./new-hire-tasks";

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
