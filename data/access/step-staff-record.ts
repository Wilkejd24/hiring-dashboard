// Staff record a step for a candidate who answered by email or on paper.

import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { staffRecordStepTx, type StaffStepInput, type StaffStepRecorded } from "@/data/hiring/step-staff-record";
import { checkDocumentFile, type DocumentMediaType } from "@/data/core/document-types";
import { asStoredFile, deleteStored, storeUploads, type CheckedUpload } from "./stored-files";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/** What staff post for a step: a questionnaire's answers and optional file, or a video link and note. */
export type StaffStepPost =
  | { kind: "questionnaire"; answers: Record<string, unknown>; file: { name: string; bytes: Uint8Array } | null; removeFile: boolean }
  | { kind: "intro_video"; url: unknown; note: unknown };

const QUESTIONNAIRE_TYPES: ReadonlySet<DocumentMediaType> = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
export const QUESTIONNAIRE_FILE_TYPE = "Attach the completed questionnaire as a PDF or Word file.";
export const STAFF_STORAGE_FAILED = "Couldn't save the file. Nothing was changed. Try again in a few minutes.";
const STAFF_FILE_EVENTS = { storeFailed: "candidate_step.store_failed", deleteFailed: "candidate_step.orphan_delete_failed" } as const;

export type StaffStepSaved = StaffStepRecorded;

/**
 * Records a questionnaire or intro video for a candidate (`candidate_step.manage`),
 * or corrects one staff added (`corrects`: its submission id). Nothing is sent
 * to the candidate. Event `candidate_step.recorded` (ids, kind and counts).
 */
export async function recordStepForCandidate(
  actor: Actor | null,
  applicationId: string,
  stepId: string,
  post: StaffStepPost,
  corrects: string | null = null,
): Promise<ActionResult<StaffStepSaved>> {
  const action = "candidate_step.recorded";
  const refused = await permissionFirst<StaffStepSaved>(actor, "candidate_step.manage", action, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (corrects !== null && !applicationIdSchema.safeParse(corrects).success) return fail("invalid_input", "Reload the page and try again.");

  let upload: CheckedUpload | null = null;
  if (post.kind === "questionnaire" && post.file) {
    const check = checkDocumentFile(post.file.name, post.file.bytes.byteLength, post.file.bytes);
    const message = !check.ok ? check.message : QUESTIONNAIRE_TYPES.has(check.mediaType) ? null : QUESTIONNAIRE_FILE_TYPE;
    if (!check.ok || message) return fail("file_refused", message!, { file: message! });
    upload = { fileName: check.fileName, mediaType: check.mediaType, bytes: post.file.bytes };
  }
  const kept = upload ? await storeUploads([upload], STAFF_FILE_EVENTS) : null;
  if (upload && !kept) return fail("storage_failed", STAFF_STORAGE_FAILED);
  const cleanUp = async () => {
    if (kept) await deleteStored(kept.store, kept.stored.map((s) => s.storageKey), STAFF_FILE_EVENTS.deleteFailed);
  };
  const input: StaffStepInput =
    post.kind === "questionnaire"
      ? { kind: "questionnaire", answers: post.answers, file: kept ? asStoredFile(kept.stored[0]) : null, removeFile: post.removeFile }
      : { kind: "intro_video", url: post.url, note: post.note };

  try {
    const result = await withAccess<StaffStepSaved | null>(
      actor,
      {
        permission: "candidate_step.manage",
        action,
        record: { type: "application", id: applicationId },
        details: (r) => ({
          applicationId: r.applicationId,
          roleId: r.roleId,
          stepId: r.stepId,
          candidateStepId: r.candidateStepId,
          submissionId: r.submissionId,
          kind: r.kind,
          corrected: r.corrected,
          ...(r.kind === "questionnaire" ? { answerCount: r.answerCount, questionCount: r.questionCount } : {}),
          ...(r.documentId ? { documentId: r.documentId } : {}),
        }),
      },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        return staffRecordStepTx(tx, applicationId, stepId, a.userId, input, corrects);
      },
    );
    if (!result) {
      await cleanUp();
      return fail("not_found", APPLICATION_NOT_FOUND);
    }
    return ok(result);
  } catch (error) {
    await cleanUp();
    return hiringResult(error);
  }
}
