import { checkDocumentFile } from "@/data/core/document-types";
import { NotPermittedError } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { findLinkTx, hashToken, isTokenShaped, linkState } from "@/data/hiring/applicant-links";
import { isHiringInputError } from "@/data/hiring/errors";
import {
  acknowledgeTx,
  saveDetailsTx,
  tickTx,
  uploadAllowedTx,
  uploadTx,
  TASK_GONE,
  type HireTaskDone,
} from "@/data/hiring/new-hire-tasks";
import {
  hireTaskTx,
  hireTasksTx,
  ownDetailsTx,
  taskCompanyFileTx,
  type HireTaskView,
} from "@/data/hiring/new-hire-task-views";
import { submissionsTx, type Submissions } from "@/data/hiring/new-hire-submissions";
import type { NewHireDetails } from "@/data/hiring/new-hire-details-seal";
import { saveQuickWordTx, QUICK_WORD_CLOSED } from "@/data/hiring/quick-word";
import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { assertAccess, withAccess, type Actor } from "./index";
import { withApplicantAccess } from "./applicant";
import { asStoredFile, deleteStored, storeUploads } from "./stored-files";

/**
 * The new hire's own tasks through the data access layer (Epic 8 story 8.6, AD-4, INV-8, INV-9). The application is
 * the one the `hd_applicant` cookie's link opens, never one named in a request. Events carry ids and enums only:
 * `new_hire.task_submitted` `{onboardingId, taskId, kind, corrected}`, `new_hire.task_viewed`, `new_hire.file_opened`
 * and, for staff, `onboarding.details.viewed`. An address, a contact, a file name or a token is never recorded.
 */

export const LINK_STOPPED = "Your link has stopped working. Ask for a new one by email.";
export const TASK_STORAGE_FAILED = "We couldn't save your file. Nothing was sent. Try again in a few minutes.";
export const FILE_EVENTS = { storeFailed: "new_hire_task.store_failed", deleteFailed: "new_hire_task.orphan_delete_failed" } as const;

export type HireTaskAnswer = {
  status: 200 | 400 | 403 | 404 | 409 | 503;
  body: { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
};

type Context = { ip: string | null; now?: Date };

const refuse = (status: HireTaskAnswer["status"], code: string, message: string, fields?: Record<string, string>): HireTaskAnswer => ({
  status,
  body: { ok: false, error: { code, message, ...(fields ? { fields } : {}) } },
});

const submittedDetails = (r: HireTaskDone) => ({ onboardingId: r.onboardingId, taskId: r.taskId, kind: r.kind, corrected: r.corrected });

async function submit(token: string | null | undefined, run: (tx: Tx, applicationId: string) => Promise<HireTaskDone | null>, context: Context): Promise<HireTaskAnswer> {
  if (!token) return refuse(403, "link_required", LINK_STOPPED);
  try {
    const result = await withApplicantAccess<HireTaskDone>(
      token,
      { action: "new_hire.task_submitted", details: submittedDetails },
      async (tx, a) => {
        const done = await run(tx, a.applicationId);
        // An unknown task, or one of another application, is refused and recorded with a rule (INV-8).
        if (!done) throw new NotPermittedError("task_unknown", TASK_GONE);
        return done;
      },
      context,
    );
    if (result.ok) return { status: 200, body: { ok: true } };
    if (result.denied) return refuse(result.rule === "task_unknown" ? 404 : 409, result.rule, result.denied.message);
    return refuse(403, "link_refused", LINK_STOPPED);
  } catch (error) {
    if (isHiringInputError(error)) return refuse(400, error.code, error.message, error.fields);
    throw error;
  }
}

/**
 * Story 20.4: the hire's one-line answer, for their own application only. Event `new_hire.quick_word_saved` holds ids
 * only; the words are never recorded or logged.
 */
export async function saveQuickWord(token: string | null | undefined, input: unknown, context: Context): Promise<HireTaskAnswer> {
  if (!token) return refuse(403, "link_required", LINK_STOPPED);
  try {
    const result = await withApplicantAccess<{ onboardingId: string } | null>(
      token,
      { action: "new_hire.quick_word_saved", details: (r) => ({ ...r }) },
      async (tx, a) => {
        const saved = await saveQuickWordTx(tx, a.applicationId, input, context.now ?? new Date());
        if (!saved) throw new NotPermittedError("quick_word_closed", QUICK_WORD_CLOSED);
        return saved;
      },
      context,
    );
    if (result.ok) return { status: 200, body: { ok: true } };
    return result.denied ? refuse(409, result.rule, result.denied.message) : refuse(403, "link_refused", LINK_STOPPED);
  } catch (error) {
    if (isHiringInputError(error)) return refuse(400, error.code, error.message);
    throw error;
  }
}

/** E08-REQ-40: "I have read this". `confirmed` must be exactly `true`. */
export function acknowledgeTask(token: string | null | undefined, taskId: string, confirmed: unknown, context: Context) {
  return submit(token, (tx, applicationId) => acknowledgeTx(tx, applicationId, taskId, confirmed), context);
}

/** E08-REQ-45: a Just do it task. */
export function tickTask(token: string | null | undefined, taskId: string, context: Context) {
  return submit(token, (tx, applicationId) => tickTx(tx, applicationId, taskId), context);
}

/** E08-REQ-42, 43: the D12 details, sealed. Anything beyond those fields is dropped. */
export function submitDetails(token: string | null | undefined, taskId: string, input: unknown, context: Context) {
  return submit(token, (tx, applicationId) => saveDetailsTx(tx, applicationId, taskId, input, context.now), context);
}

/**
 * E08-REQ-41: one file for an Upload task, checked by the document rules, stored, attached as a document of the
 * application and the task marked Done in one transaction. Returns the document id for text extraction after the
 * response. A refused answer deletes the stored object again.
 */
export async function uploadTaskFile(
  token: string | null | undefined,
  taskId: string,
  file: { name: string; bytes: Uint8Array },
  context: Context,
): Promise<HireTaskAnswer & { documentId: string | null }> {
  const none = (a: HireTaskAnswer) => ({ ...a, documentId: null });
  if (!token) return none(refuse(403, "link_required", LINK_STOPPED));
  // Nothing is stored for a link that doesn't work or a task that isn't an open Upload task of this application:
  // those go to the gate, which refuses and records them (INV-8).
  const now = context.now ?? new Date();
  const allowed = isTokenShaped(token)
    ? await getDb().transaction(async (tx) => {
        const link = await findLinkTx(tx, await hashToken(token));
        return link && linkState(link, now) === "ok" ? uploadAllowedTx(tx, link.applicationId, taskId) : false;
      })
    : false;
  if (!allowed) return { ...(await submit(token, async () => null, context)), documentId: null };
  const check = checkDocumentFile(file.name, file.bytes.byteLength, file.bytes);
  if (!check.ok) return none(refuse(400, "invalid_input", "Check the highlighted fields.", { file: check.message }));
  const kept = await storeUploads([{ fileName: check.fileName, mediaType: check.mediaType, bytes: file.bytes }], FILE_EVENTS);
  if (!kept) return none(refuse(503, "storage_failed", TASK_STORAGE_FAILED));
  const stored = asStoredFile(kept.stored[0]);
  try {
    const answer = await submit(token, (tx, applicationId) => uploadTx(tx, applicationId, taskId, stored), context);
    if (answer.status !== 200) await deleteStored(kept.store, [stored.storageKey], FILE_EVENTS.deleteFailed);
    return { ...answer, documentId: answer.status === 200 ? stored.documentId : null };
  } catch (error) {
    await deleteStored(kept.store, [stored.storageKey], FILE_EVENTS.deleteFailed);
    throw error;
  }
}

export type WelcomeTasksPage =
  | { state: "ok"; applicationId: string; tasks: HireTaskView[] }
  | { state: "refused" };

/** E08-REQ-36 (8.5 renders it): the new hire's tasks from the cookie's token. Event `new_hire.task_viewed`, once an hour per link. */
export async function getWelcomeTasks(token: string | null | undefined, context: Context): Promise<WelcomeTasksPage> {
  if (!token) return { state: "refused" };
  const result = await withApplicantAccess<{ applicationId: string; tasks: HireTaskView[] }>(
    token,
    { action: "new_hire.task_viewed", details: (v) => ({ taskCount: v.tasks.length }), oncePerHourPerLink: true },
    async (tx, a) => ({ applicationId: a.applicationId, tasks: await hireTasksTx(tx, a.applicationId, context.now) }),
    context,
  );
  return result.ok ? { state: "ok", ...result.value } : { state: "refused" };
}

export type WelcomeTaskPage =
  | { state: "ok"; task: HireTaskView; details: NewHireDetails | null }
  | { state: "missing" }
  | { state: "refused" };

/** One task's screen. For a Give your details task it carries what was saved, so the form can be corrected. */
export async function getWelcomeTask(token: string | null | undefined, taskId: string, context: Context): Promise<WelcomeTaskPage> {
  if (!token) return { state: "refused" };
  const result = await withApplicantAccess<{ task: HireTaskView | null; details: NewHireDetails | null }>(
    token,
    { action: "new_hire.task_viewed", details: () => ({ taskId }), oncePerHourPerLink: true },
    async (tx, a) => {
      const task = await hireTaskTx(tx, a.applicationId, taskId, context.now);
      return { task, details: task?.kind === "details" && task.state === "done" ? await ownDetailsTx(tx, a.applicationId) : null };
    },
    context,
  );
  if (!result.ok) return { state: "refused" };
  return result.value.task ? { state: "ok", task: result.value.task, details: result.value.details } : { state: "missing" };
}

export type TaskFile = { body: ReadableStream<Uint8Array>; contentType: string; fileName: string; size: number };

/** The company file of a Read and acknowledge task: only for the cookie's own application, recorded as `new_hire.file_opened`. */
export async function openTaskFile(token: string | null | undefined, taskId: string, context: Context): Promise<TaskFile | "refused" | "missing"> {
  if (!token) return "refused";
  let storageKey: string | null = null;
  let fileName = "";
  let contentType = "application/octet-stream";
  const result = await withApplicantAccess<{ onboardingId: string; taskId: string } | null>(
    token,
    { action: "new_hire.file_opened", details: (r) => r },
    async (tx, a) => {
      const row = await taskCompanyFileTx(tx, a.applicationId, taskId);
      if (!row) return null;
      storageKey = row.storageKey;
      fileName = row.fileName;
      contentType = row.mediaType;
      return { onboardingId: row.onboardingId, taskId };
    },
    context,
  );
  if (!result.ok) return "refused";
  if (!storageKey) return "missing";
  try {
    const stored = await getFileStore().get(storageKey);
    return stored ? { body: stored.body, contentType, fileName, size: stored.size } : "missing";
  } catch (error) {
    console.error("new_hire_task.file_failed", errorFields(error));
    return "missing";
  }
}

/**
 * E08-REQ-44: the new hire's submissions for staff who manage onboarding, details opened. Anyone else, interviewers
 * included, gets null: they see only that a task is Done, from the Onboarding section. Opening the details is
 * recorded as `onboarding.details.viewed` with ids only.
 */
export async function getSubmissions(actor: Actor | null, applicationId: string): Promise<Submissions | null> {
  const a = await assertAccess(actor, { permission: "onboarding.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (a.kind !== "user" || !can(a, "onboarding.manage")) return null;
  return withAccess<Submissions | null>(
    actor,
    {
      permission: "onboarding.manage",
      action: "onboarding.details.viewed",
      record: { type: "application", id: applicationId },
      details: (r) => ({ onboardingId: r.onboardingId, applicationId, hasDetails: r.details !== null }),
    },
    (tx) => submissionsTx(tx, applicationId),
  );
}
